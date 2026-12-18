# How Wren Works Under the Hood

*17 December 2026*

This document follows one GitHub issue through Wren, from the moment someone files it to the moment the fix is live on klear.kirupa.com. Along the way, it names every service that gets involved, every API that gets called, and the file in Wren's code where each call lives.

If you want the why behind Wren, read the [TL;DR](?read=wren-tldr) first. This is the how. Onwards!

## Who Is Involved?

Before we follow an issue, here are all of the moving parts in one place:

- **GitHub** holds Klear's code and its issues. Wren talks to it only through the REST API at `api.github.com`, with one token (`GITHUB_TOKEN`).
- **Wren** is a Next.js app on Vercel, at [wren-three-plum.vercel.app](https://wren-three-plum.vercel.app). Its API routes run as **Vercel Functions**.
- **Vercel Workflow** runs each piece of long-running work (a triage, a fix) as a durable workflow made of steps.
- **Vercel Blob** is Wren's only database. Every job is one JSON file, and the context engine's index is one file per commit.
- **Global Config** holds Wren's settings (which repos, triage on or off, paused or not). The ship rules and model choices live in Blob, so the Settings tab can change them without a redeploy.
- **Runtime Cache** keeps the context engine's "which index is current" pointer warm for 30 seconds.
- **Vercel Sandbox** gives each fix its own Firecracker microVM with a real checkout of Klear.
- **GitHub Copilot**, through the Copilot SDK, runs every model call on my Copilot subscription.
- **Vercel CI** runs Klear's tests, its build, and a smoke test against each deployment.
- **Deployment Checks** stop Vercel from promoting a production deployment until Vercel CI passes on it.
- **Klear** is the app being looked after. Its Vercel project serves klear.kirupa.com, plus one function for filing bugs.

Now let's file an issue.

## Step 1: Someone Files an Issue

There are three ways in, and all three end with an issue on `kirupa/klear`:

1. **On GitHub.** Someone opens an issue the usual way.
2. **From Klear's File a Bug button.** The dialog posts the title and description to `POST /api/file-bug`, a Vercel Function in Klear's own project ([`Web/api/file-bug.mjs`](https://github.com/kirupa/klear/blob/main/Web/api/file-bug.mjs)). The function checks that the post came from Klear's own page, drops bots through a hidden field, holds each address to 5 reports an hour, and defuses any `@name`. Then it calls `POST /repos/kirupa/klear/issues` with `KLEAR_GITHUB_TOKEN` and the label `from-klear`. Nobody has to sign in, because the token lives in the function and never reaches the browser.
3. **From Wren's chat.** When I ask the chat for a change without naming an issue, `startFromRequest` in [`lib/start.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/start.ts) calls `POST /repos/kirupa/klear/issues` first, with the label `wren:filed`. I already asked for the change, so this issue skips triage and goes straight to Step 4.

The rest of this document follows the first two, which go through triage.

## Step 2: Wren Notices the Issue

GitHub doesn't tell Wren about new issues. Wren goes and looks, and it looks in two ways:

- A **Vercel cron schedule** in [`vercel.json`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/vercel.json) calls `GET /api/cron/triage` every minute. That route only runs when the request carries Vercel's `CRON_SECRET`.
- The **Live page** polls `GET /api/live` every 1.5 seconds while someone has it open, and each poll also looks for new issues, at most once every four seconds per function instance. That's why an issue shows up within seconds during a demo, instead of within a minute.

When I built this, Vercel Authentication answered every request to Wren, GitHub's included, so a webhook couldn't reach it. Polling works either way.

Both paths call `triageNewIssues` in [`lib/triage.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage.ts), which does the following:

1. It reads Wren's settings from Global Config. If Wren is paused or triage is off, it stops here.
2. It reads, from Blob, when Wren started watching the repo, so turning triage on doesn't sweep up an old backlog.
3. It calls `GET /repos/kirupa/klear/issues?since=…` and keeps the open issues (not pull requests) created after that moment.
4. It drops any issue that `wantsTriage` says no to: one labeled `wren:skip`, `wren:triaged`, or `wren:filed`, or a stranger's issue when triage is set to collaborators only. A `from-klear` issue counts as a stranger's, even though my account filed it.
5. For each issue left, `startTriage` writes the job's JSON to Blob at `jobs/issue-klear-<number>.json` with `allowOverwrite: false`.

That last write is the lock. Two cron runs or two Live polls can race for the same issue, and Blob lets only one of them create the file. The winner calls `start(triageWorkflow, …)`, and the loser moves on.

## Step 3: The Triage Workflow

Triage runs as a Vercel Workflow ([`workflows/triage.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage.ts)). The function is marked `"use workflow"`, and each thing it awaits is marked `"use step"`.

That split matters. Workflow saves the result of every finished step, so if the function dies halfway through, the workflow picks up at the step it was on, and it doesn't redo the finished ones. A failed step gets retried. Every step also updates the job's JSON in Blob, and that JSON is the changelist that the Live page shows.

Triage takes six steps.

### 3a. Read the Issue

`loadIssue` calls `GET /repos/kirupa/klear/issues/<number>` and keeps the title, the body (up to 8,000 characters), and the author.

### 3b. The Context Engine Writes a Briefing

Before any model reads a word, `briefing` asks the context engine for an edit map of the code this issue is about. To see where that comes from, we have to look at how the engine keeps itself current.

A second cron schedule calls `GET /api/cron/context` every minute. It calls `GET /repos/kirupa/klear/commits/main`, and if main has moved past the current index, it claims that commit in Blob (the same create-once lock as before) and starts `contextWorkflow`. That workflow does the following:

1. It downloads the repo at that exact commit with `GET /repos/kirupa/klear/tarball/<sha>`, with no clone and no sandbox, and reads the tarball in memory.
2. It builds one SQLite database (Node's built-in `node:sqlite`) in [`lib/engine/build.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/build.ts). The database has every text file, an FTS5 full-text index with the trigram tokenizer, a symbol outline, a graph of who imports what, one-line summaries, and 60-line chunks. Secrets, lock files, build output, and `node_modules` are never indexed.
3. It gzips the database and writes it to Blob as `context/kirupa-klear/index-<sha>.sqlite.gz`, then points `current.json` at it.

A briefing reads that index. The pointer comes from instance memory, then Runtime Cache (30 seconds), then Blob. The index file downloads to `/tmp` once per function instance and is opened in process, so each query is a local SQLite call, not a network call.

There are no embeddings in this. Copilot doesn't offer an embedding model, so "search by meaning" is BM25 ranking over the trigram index ([`lib/engine/query.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/query.ts)).

### 3c. The Triager Classifies It

`triagerPass` is the first model call. All of Wren's model calls go through one function, `copilotRun` in [`lib/copilot.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts), so here is what one call really does:

1. **The client.** Each function instance starts one `CopilotClient`, with the Copilot runtime running in process and signed in with `COPILOT_GITHUB_TOKEN`. That's a token for my Copilot subscription, so there is no AI Gateway and no API key in the path. The client starts in `"empty"` mode: no built-in tools, no config discovery, and no skills.
2. **The session.** Each agent run opens a fresh session with Wren's own system prompt (`mode: "replace"`), the model chosen for that role, and only Wren's tools. A permission handler approves calls to those tools and rejects everything else.
3. **The answer.** The Triager has no tools. Its prompt carries the issue and the briefing, and `responseSchema` asks for JSON that matches a Zod schema: kind, priority, a summary, whether the issue is clear, and its open questions. If the answer is a placeholder or contradicts itself, Wren asks once more and spells out what was wrong.
4. **The meter.** Wren listens for the session's `assistant.usage` events, which carry the input, output, reasoning, and cached tokens for each model call. Those numbers go into the changelist.

The model for each role comes from the Settings tab, saved in Blob at `settings/models.json`, so I can change it with no redeploy.

### 3d. The Scout Plans the Change

`scoutPass` opens a session that has tools: the context engine's `search_code`, `ranked_search`, `find_symbol`, `outline`, `read_file`, `list_dir`, `who_references`, and `follow_references`. When the model calls one, the Copilot runtime calls back into Wren's handler, which runs the SQLite query and returns text.

Two limits keep the Scout from wandering. It gets at most 12 model calls, and a lookup budget caps how many lookups it makes and how many characters come back. The Scout's answer is a plan: which files, which lines, and what to change.

### 3e. The Reviewer Weighs the Risk

`reviewerPass` is another schema-shaped answer: a risk level, whether the change is likely small, any concerns, and a recommendation (start it, needs more information, needs my call, or don't do it).

### 3f. The Triage Goes on the Issue

`publishTriage` calls `POST /repos/kirupa/klear/issues/<number>/comments` with all three agents' findings, then `POST …/labels` with `wren:triaged` and a kind label.

### 3g. Wren Decides Whether to Start

`notMinor` in [`lib/triage-policy.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage-policy.ts) is plain code, not a model. A fix starts on its own only when all of these hold:

- Wren isn't paused, and auto-fix is on.
- The issue is clear, and it isn't a question.
- The Reviewer recommends starting it, rates it within the auto-fix risk limit, and expects a small change.

If any of these fails, the job stops at **Triaged** and shows up in Live under **Needs you**. Otherwise `autoStartFix` calls `startChange`, which writes a new change job to Blob and calls `start(changeWorkflow, …)`.

## Step 4: The Change Workflow

The change workflow lives in [`workflows/change.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts), and most of its steps live in [`workflows/steps.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts). It's the longest part of the trip.

### 4a. A Sandbox With a Real Checkout

`prepareSandbox` calls `Sandbox.create` with the name `wren-<jobId>`, 2 vCPUs, a 30-minute timeout, and `persistent: true`, so a retried step finds the same VM through `Sandbox.get`. Inside the VM, it runs one bash command through `sandbox.runCommand`:

1. `git clone --depth 50` of Klear, anonymously first, because Klear is public. A private repo is cloned with the token, and the token is scrubbed from the remote right away, since the agent's own commands could otherwise read it from `.git/config`.
2. A new branch, `wren/<jobId>`.
3. `git rev-parse main`, which records the base commit the change starts from.

### 4b. A Fresh Briefing for the Fix

This is the same engine call as before, now worded for the Implementer.

### 4c. The Reproducer Proves the Bug (Bugs Only)

When triage says it's a bug, a test has to fail first:

1. Wren runs Klear's test command once, to see what passes before anything changes.
2. Klear's bugs are often visual, so `prepareBrowser` installs PHP, Playwright, and headless Chromium in the sandbox, which takes about a minute.
3. The Reproducer agent gets tools that run inside the sandbox, including `look_at_page`, which opens Klear in a real browser at any window size. It writes a test that should fail because of the bug.
4. Wren checks the result itself, without trusting the agent. The new test has to fail on the unchanged code. If it does, Wren records each test file's git blob hash, saves the browser screenshots to Blob, and posts the reproduction on the issue.

### 4d. The Implementer Changes the Code

`runImplementer` opens a Copilot session with sandbox tools (`read_file`, `search`, `edit_file`, `write_file`, and `run_command`). Every one of them is a `sandbox.runCommand` call inside the VM, and every call is logged in the changelist. The Implementer also gets the engine's `outline` and `find_symbol` for looking around main.

It has a budget of 40 model calls. When it runs out, it gets one short wrap-up turn, so its work isn't lost. If Copilot answers with a rate limit, the workflow sleeps 65 seconds (a durable sleep, so nothing runs while it waits) and tries again.

### 4e. Checks and the Diff

`runChecks` runs `node Web/tests/run.mjs && node Web/tools/build-static.mjs` in the sandbox. That's Klear's whole test suite plus its production build. `collectDiff` runs `git diff` against the base commit and counts files and lines.

### 4f. The Reviewer Reads the Diff

First, `blastRadius` asks the engine `who_references` for each changed file, so the Reviewer knows what else could break. Then `reviewChange` is one more model call. By default, the Reviewer runs on a model from a different vendor than the Implementer's, so it isn't grading its own model's work. It returns a verdict, a risk level, a summary, any issues, and the commit title.

If the Reviewer asks for changes, or the checks fail, the Implementer gets another round with the Reviewer's issues, up to 2 rounds per revision. When the Reviewer has nothing concrete left to fix, the loop stops and the ship rules decide.

### 4g. The Reproduction Test Has to Pass, Untouched

For a bug, `confirmReproductionFixed` checks that the test files' blob hashes are byte-for-byte the same as before the fix, and that the test command passes now. This rule exists because the Implementer once edited the Reproducer's test to make its own fix pass.

### 4h. The Ship Rules Decide

`route` in [`lib/ship-route.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/ship-route.ts) is plain code again. A change ships on its own only when all of these hold:

- Auto-ship is on, and Wren can write to GitHub.
- The Reviewer approved it, at or under the risk limit.
- Checks are configured, and they passed.
- The change fits under the line and file limits (80 lines in 4 files for Klear today).
- It touches no protected path.
- It doesn't change the UI, when UI changes are set to wait for me.
- For a bug, the bug was reproduced, and the same untouched test passes now.

Every rule that fails becomes a reason, and the reasons are exactly what Live shows under "Why it needs you."

## Step 5a: Shipping on Its Own

When `route` says "auto," the change takes this path:

1. **A commit and a branch.** `pushCommit` runs `git add -A`, then commits with the Reviewer's title and a `Fixes #<number>` trailer. It pushes to `wren/<jobId>` with `git push https://x-access-token:…@github.com/kirupa/klear.git`, with the credential helper turned off, so the token never lands on disk.
2. **Vercel builds a preview.** Vercel's Git integration sees the branch and builds a preview deployment.
3. **Vercel CI tests it.** Klear's `turbo.json` tags three tasks with `ci`: `test`, `build:static`, and `smoke`. The smoke test runs against that commit's own deployment, using OIDC. Vercel CI reports the result as a GitHub commit status named "Vercel CI."
4. **Wren waits for that status.** `waitForCI` calls `GET /repos/kirupa/klear/commits/<sha>/status` every 15 seconds, until "Vercel CI" says success or failure.
5. **Main moves forward.** `moveBranch` calls `PATCH /repos/kirupa/klear/git/refs/heads/main` with `force: false`. That only succeeds as a fast-forward, so if main moved while Wren worked, the call fails, and Wren opens a pull request instead.
6. **Production waits for CI too.** Main moved, so Vercel builds a production deployment, and Vercel CI runs again on it. Deployment Checks keep the old version live until CI passes. `finishShip` waits for CI, then for the "Vercel" commit status.
7. **Wren confirms what's really live.** `waitForLive` fetches `https://klear.kirupa.com/version.json` every 10 seconds, until the commit it reports matches ours. A green status isn't enough on its own, so Wren checks the thing a visitor actually gets.
8. **The issue closes itself.** The `Fixes #<number>` trailer landed on main, so GitHub closes the issue.
9. **The index catches up.** `waitForReindex` waits for the context engine's pointer to reach the new commit, so the next issue's agents read the code that's live now.
10. **Cleanup.** The workflow's `finally` block calls `destroySandbox`, whether the job shipped or failed.

On a one-line docs fix, Steps 1 through 5a took under two minutes ([issue #13](https://wren-three-plum.vercel.app/?issue=13)).

## Step 5b: Waiting for Me

When `route` says "ask," Wren hands the change to a person:

1. **A pull request.** `pushCommit` pushes the branch, and `openPullRequest` calls `POST /repos/kirupa/klear/pulls`.
2. **A preview.** `waitForDeployment` reads the "Vercel" commit status, and the preview URL comes from the comment that `vercel[bot]` posts on the pull request. Vercel CI runs on it as well.
3. **The pause.** The workflow calls `createHook` and saves the hook's token in the job. Then it suspends. Nothing is running while it waits, not even for days, and a redeploy of Wren doesn't lose it.
4. **My decision.** Approve, Revise, or Reject in Live calls `POST /api/jobs/<id>/decision`. That route calls `resumeHook` with the token, which wakes the workflow up with my answer. It also posts my decision and note on the issue with `postDecision`, so GitHub keeps the whole conversation.
5. **What happens next.**
   - **Approve** calls `PUT /repos/kirupa/klear/pulls/<n>/merge` with `merge_method: "squash"`, then runs the same `finishShip` as Step 5a.
   - **Revise** sends my note back to the Implementer for another revision, up to 5. A revised change keeps its pull request, so it always comes back to me.
   - **Reject** calls `PATCH …/pulls/<n>` to close the pull request, then `DELETE …/git/refs/heads/<branch>`.

## Watching It Happen

The Live page is a client component that polls `GET /api/live?issue=<n>` every 1.5 seconds. That route reads the issue from GitHub (cached for 10 seconds) and both jobs' JSON from Blob.

`buildStages` in [`lib/live-stages.ts`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/live-stages.ts) is a pure function. It sorts every changelist entry into one of fifteen stages, from "Issue opened" to "Context engine reindexes main." Live adds no tracking of its own, so what Live shows is exactly what the workflows wrote down.

## Where the Secrets Live

There are only a few, and each one stays in one place:

- `GITHUB_TOKEN` is in Wren's Vercel project. It reads and writes Klear's issues, statuses, branches, and pull requests. It never goes into the sandbox's `.git/config`, and command output is masked before it's logged.
- `COPILOT_GITHUB_TOKEN` is in Wren's project, for model calls.
- `CRON_SECRET` is in Wren's project, so only Vercel's scheduler can trigger the cron routes.
- `KLEAR_GITHUB_TOKEN` is in Klear's project, used only by the File a Bug function.
- Sandbox authenticates with the project's OIDC credentials, which its SDK reads from the request that's running. That's why Wren's tool handlers run inside a saved copy of the request's context (the Friction Log tells that story).

The agents never see any of these. Each Copilot session can only call the tools Wren handed it, and the permission handler turns down everything else.

## What It Costs

Every model call's tokens land in the job, so the cost of an issue is something we can read rather than guess. [Issue #35](https://wren-three-plum.vercel.app/?issue=35), a dark-mode link color bug, went from filed to live in 4 minutes 35 seconds, with 6 agents taking turns and 130.4k tokens across 21 model calls.

The context engine is the reason those numbers stay small. On my benchmark of ten changes, it cut the Implementer's tokens by 42%.

## Questions the Panel Might Ask

**Why poll instead of using a webhook?** When I built this, Vercel Authentication answered every request to Wren, so GitHub couldn't reach it. A one-minute cron plus the Live page's fast poll gets an issue picked up in seconds, and the create-once claim in Blob means overlapping pollers never triage an issue twice.

**Why Vercel Workflow?** A fix takes minutes and sometimes waits days for me. Workflow saves every finished step, retries failed ones, sleeps without running anything, and suspends on a hook until I decide. I can redeploy Wren in the middle of a job, and the job continues at the step it was on.

**Why Blob instead of a database?** Each job is one JSON document that one workflow writes, and the Live page reads it. Blob's create-once write gives me the lock I need, and the index is one immutable file per commit. A database would have added a service without solving a problem I had.

**Why the Copilot SDK instead of the AI Gateway?** I wanted my Copilot subscription to pay for the models, and the Gateway works with API keys, which a subscription doesn't come with. Before I switched, the free models' rate limits also shaped the step budgets and the wrap-up turn.

**What happens if a function dies in the middle of a fix?** The workflow resumes at the step it was on. The sandbox is named after the job and marked persistent, so `Sandbox.get` finds the same VM and the same checkout.

**What stops a bad change from reaching production?** Three things, and each one is independent of the others. The ship rules in `route` decide whether a change may skip me. Vercel CI has to pass on the branch before main moves. Deployment Checks hold production until CI passes again on main. After all that, Wren still reads `version.json` before it calls anything shipped.

**What can an anonymous bug report make Wren do?** It can start triage, and if the issue is clear and low risk, a fix. That fix still faces every gate above. The report can't ping anyone, can't skip triage, and counts as a stranger's issue when triage is set to collaborators only.
