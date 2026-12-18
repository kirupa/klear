# How Wren Works Under the Hood

*17 December 2026*

When someone reports a bug in Klear, a lot of things are going to happen before the fix appears on klear.kirupa.com. A bunch of helpers pass the work from one to the next, and most of them live on Vercel or GitHub.

In this document, we will follow one bug report through all of them, in plain words. Every time the work moves to a different service, there's a link to the exact code that makes the move, so you can check that each step really happens the way it's described here. If you want the *why* behind Wren, the [TL;DR](?read=wren-tldr) covers that. This document is the *how*. Onwards!

## Our Trip in One Picture

Before we zoom in, our trip from start to finish looks as follows:

<img src="images/hood-trip.png?v=91d4554174" alt="Six cards from top to bottom, joined by arrows. 1, someone files an issue on GitHub, from Klear&#x27;s File a Bug button, or from Wren&#x27;s chat (GitHub Issues). 2, Wren notices it: a timer checks every minute, and the Live page checks every few seconds (Vercel Cron and Vercel Blob). 3, three agents look at it: the Triager sorts it, the Scout plans it, and the Reviewer weighs the risk (Vercel Workflow and GitHub Copilot). 4, agents fix it in a private computer, a fresh copy of Klear where they edit the code and run the tests (Vercel Sandbox). 5, the ship rules decide: small, safe, tested changes go on their own, and everything else waits for me (lib/ship-route.ts). 6, it goes live: tested again by Vercel CI, deployed, then checked on the real site (Vercel CI and Deployment Checks)." width="650" height="901">

Each card is one stop on the trip, and the blue chip under it names the service doing the work at that stop. The rest of this document walks down these cards one at a time.

## Meet the Helpers

The trip uses a handful of services, so let's meet them before we start. Each helper gets a plain description first, then its proper name:

- A place that holds Klear's code and its list of things to fix. Each item on that list is an **issue**, and the place is **GitHub**. Wren never clicks around GitHub's website. It talks to GitHub through the **REST API**, which is a set of web addresses that programs call instead of pressing buttons.
- Little programs that wake up when someone visits their web address, do one job, and go back to sleep. These are **Vercel Functions**, and all of Wren's code runs this way, at [wren-three-plum.vercel.app](https://wren-three-plum.vercel.app).
- A to-do list that remembers how far it got, even if the computer running it crashes. That's **Vercel Workflow**.
- A filing cabinet in the cloud, where every file has a name. That's **Vercel Blob**, and it's the only place Wren keeps its records.
- A brand new computer that Wren borrows for one fix and gives back afterward. That's **Vercel Sandbox**.
- The brains that read the bug and write the fix. Those are AI models, and Wren reaches them through **GitHub Copilot**, paid for by my Copilot subscription.
- An inspector who runs Klear's tests before anything goes live. That's **Vercel CI**.
- A gate in front of the real website that stays closed until the inspector says yes. That's **Deployment Checks**.

There are two smaller notepads too. **Global Config** holds Wren's settings, like which repo it watches and whether it's paused. **Runtime Cache** remembers a small fact for a few seconds, so Wren doesn't have to look it up again and again.

## Step 1: Someone Files an Issue

A bug report can get into GitHub in three ways:

<img src="images/hood-doors.png?v=a25cda7a3d" alt="Three cards side by side, each with an arrow down into one blue box. GitHub&#x27;s website: anyone opens an issue the usual way (github.com). Klear&#x27;s File a Bug: a Vercel Function files it, with no sign-in (POST /api/file-bug). Wren&#x27;s chat: Wren files the issue, then starts the fix (startFromRequest). All three arrows land on the blue box, Klear&#x27;s issues on GitHub: every change starts here, so GitHub keeps the record." width="650" height="350">

Look at the three cards across the top. They all end in the same blue box, which is Klear's list of issues on GitHub. Here is what happens behind each of these cards:

1. **GitHub's website.** Someone opens an issue the usual way. There is no Wren code here at all.
2. **Klear's File a Bug button.** The dialog in the browser [sends the title and description to `/api/file-bug`](https://github.com/kirupa/klear/blob/2a503079310a123dc2a696ebe9cae0034b6a016a/Web/public/app/ui/bug-report.js#L115), which is a Vercel Function in Klear's own project. The function [asks GitHub to create the issue](https://github.com/kirupa/klear/blob/2a503079310a123dc2a696ebe9cae0034b6a016a/Web/api/file-bug.mjs#L70), with the label `from-klear`.
3. **Wren's chat.** When I ask the chat for a change and don't name an issue, Wren [files one on GitHub first](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/start.ts#L62), with the label `wren:filed`. I already asked for the fix, so this issue skips Steps 2 and 3 and jumps straight to Step 4.

Why does File a Bug need a function at all? Creating an issue needs a GitHub **token**, which works like a house key. We can't hand our house key to every visitor's browser, so the function keeps the key and does the creating itself. Before it does, the function checks that the request came from Klear's own page, that it isn't a bot, and that one person isn't sending a flood of reports.

## Step 2: Wren Notices the Issue

GitHub doesn't ring Wren's doorbell when a new issue arrives. Wren has to go and check the mailbox, and it does that in two ways:

<img src="images/hood-notice.png?v=2bc0738187" alt="Two cards at the top: Vercel Cron calls /api/cron/triage every minute, and the Live page calls /api/live every 1.5 seconds. Both point down to: Wren asks GitHub what&#x27;s new, the issues opened since Wren started watching (GET /repos/kirupa/klear/issues). That points down to: Wren claims the issue. It creates jobs/issue-klear-N.json, and only the first caller can create it (Vercel Blob, allowOverwrite false). Two arrows lead down from there. In green, the first caller wins and starts the triage workflow (Vercel Workflow). In gray, anyone after that finds the file already exists, so it moves on." width="650" height="586">

Start at the two cards on top. They are the two ways Wren checks:

- **A timer.** Every minute, Vercel calls [`/api/cron/triage`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/app/api/cron/triage/route.ts#L7) by itself. This is a **Vercel Cron** schedule, written in Wren's [`vercel.json`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/vercel.json). The route checks a secret password, so only Vercel's timer can run it.
- **The Live page.** While someone has Wren's Live page open, it calls `/api/live` every 1.5 seconds, and each call [also checks for new issues](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/app/api/live/route.ts#L29). This is why a new issue appears within seconds during a demo.

Both paths lead to the same code, [`triageNewIssues`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage.ts#L27). It reads Wren's settings, then [asks GitHub for the issues opened since Wren started watching](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/github.ts#L119). It skips any issue labeled `wren:skip`, `wren:triaged`, or `wren:filed`.

Now look at the lock card in the middle. The timer and the Live page can both find the same new issue at the same moment, a bit like two kids reaching for the last cookie. We want only one of them to get it. So Wren [creates a file named after the issue in Blob](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage.ts#L66), with `allowOverwrite: false`. Blob lets only the first caller create that file. Whoever wins [starts the triage workflow](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage.ts#L67), and everyone else sees that the file already exists and moves on.

## Step 3: Three Agents Look at It

Triage runs as a Vercel Workflow, so let's first see what a workflow does for us. Think of a video game that saves after every level. If the game crashes in level 3, we don't replay levels 1 and 2. We start again at level 3. A workflow is a list of **steps**, and it saves after each step. Here is what that looks like when something goes wrong:

<img src="images/hood-replay.png?v=9ecaffcbcc" alt="Two rows of three steps. The first try: step 1, read the issue, saved. Step 2, write the briefing, saved. Step 3, the function crashes. After the crash, Workflow runs it again: steps 1 and 2 are skipped because they were already saved, and step 3 runs and the work carries on." width="650" height="428">

In the top row, steps 1 and 2 finished and were saved, and then the function crashed during step 3. In the bottom row, Workflow ran it again. It skipped steps 1 and 2 because their results were already saved, and it ran step 3. In Wren's code, the [workflow function](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage.ts#L13) is marked `"use workflow"`, and each step it calls is marked `"use step"`. A step that fails gets tried again on its own.

Every step also writes what it did into the issue's file in Blob. That file is the **changelist**, and it is what the Live page shows.

Here are triage's seven steps, with a link wherever the work goes to another service:

1. **Read the issue.** Wren [asks GitHub for the issue's title and text](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L22).
2. **Get a briefing.** The context engine [writes a short guide to the code this issue is about](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/engine-steps.ts#L49). The next section shows how.
3. **The Triager sorts it.** [One model call through Copilot](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L37) says what kind of issue it is, how urgent it is, and whether it's clear. A later section shows what one model call looks like.
4. **The Scout plans it.** [Another Copilot session](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L173), this time with the context engine's search tools, finds the files and lines to change. It gets at most 12 model calls.
5. **The Reviewer weighs the risk.** One more model call rates the risk and recommends starting, asking for more detail, asking me, or not doing it.
6. **Post it on the issue.** Wren [comments on the GitHub issue and adds labels](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L131), so anyone reading the issue sees what the agents found.
7. **Start the fix, or wait for me.** A [plain-code checklist](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage-policy.ts#L39) asks: is it clear, is it small, is the risk low, and does the Reviewer say start? If every answer is yes, Wren [starts a new workflow for the fix](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/start.ts#L50). If not, the issue waits for me in Live.

### The Context Engine: Wren's Map of the Code

Before the agents read a single word, they get a map of the code. The map is built ahead of time, and it's kept current:

<img src="images/hood-engine.png?v=4f4a425dcf" alt="Five cards from top to bottom. Every minute, has main moved? If Klear&#x27;s main branch has a new commit, the engine builds a new index for it (Vercel Cron, GET /commits/main). Download Klear at that commit: GitHub sends the whole repo as one zipped file (GET /repos/kirupa/klear/tarball/sha). Build one search file: a SQLite database with every file, full-text search, symbols, and who imports what (node:sqlite, FTS5 trigram). Save it: one file per commit, and a small note that says which file is current (Vercel Blob, Runtime Cache). Agents ask it questions: each question is a quick lookup in a copy of that file on the function&#x27;s own disk (search_code, ranked_search, find_symbol)." width="650" height="780">

Follow the cards from top to bottom:

1. **Every minute, Wren checks whether Klear's main branch moved.** A second Vercel Cron schedule [asks GitHub for main's newest commit](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/refresh.ts#L24). A **commit** is one saved change to the code, with a long ID called a **SHA**.
2. **It downloads Klear at that commit.** GitHub [sends all of the repo as one zipped file, called a tarball](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/snapshot.ts#L10). There is no full copy of the repo and no sandbox here.
3. **It builds one search file.** That's a SQLite database with every text file, a [full-text search index](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/build.ts#L88), every function's name and line, and a record of which file imports which. Secrets and build output never go in.
4. **It saves the file.** Wren [puts it in Blob, one file per commit](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/context-steps.ts#L7), plus a small note that says which file is current. Runtime Cache remembers that note for 30 seconds.
5. **Agents ask it questions.** The first question [downloads the file to the function's own disk](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/store.ts#L72). After that, every question is a quick lookup on that disk, with no trip over the network.

There is one more detail that is worth knowing if someone asks about AI search. Copilot doesn't offer an embedding model, so Wren doesn't search by meaning. Its [ranked search](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/query.ts#L90) scores files by how well their words match the question, using a classic method called BM25.

### One Model Call, Step by Step

Every agent's turn goes through one function, so it is worth seeing a single call up close. A model call is like phoning a smart friend who can say, "Read me page 12 of that book," and then give you an answer once they've heard it:

<img src="images/hood-model.png?v=4e58a9adf7" alt="Two tall boxes. On the left, Wren: a Vercel Function with the Copilot SDK inside. On the right, GitHub Copilot: the model, paid for by my Copilot subscription. Four arrows go back and forth between them, top to bottom. 1, the prompt goes from Wren to Copilot. 2, Copilot answers run search_code, and picks a tool. Wren runs the tool, and 3, sends the results back. 4, Copilot sends the answer, and Wren counts the tokens it used." width="650" height="425">

Read the arrows from top to bottom:

1. **The prompt goes out.** Wren's function [starts the Copilot runtime inside itself](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L25), signed in with my Copilot token. It [opens a session](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L108) with Wren's own instructions and a short list of tools. Copilot is allowed to use only those tools, and it's refused anything else.
2. **Copilot picks a tool.** The model decides it needs to look something up, for example with `search_code`, and asks Wren to run it.
3. **Wren runs the tool and sends back the results.** Copilot [calls Wren's own code for each tool](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L87). Steps 2 and 3 can repeat many times in one turn.
4. **The answer comes back.** When Wren needs a tidy answer, like the Triager's, it asks for JSON in a fixed shape, and Wren checks the shape.

Through all of this, [Wren listens for Copilot's usage reports](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L132) and adds up the tokens from every model call. A **token** is a small piece of a word, and it's how model usage is measured. This is where the token counts in Live come from.

## Step 4: Agents Fix It in a Private Computer

A fix needs an actual copy of Klear to change and test. So Wren borrows a brand new computer for each fix and gives it back at the end:

<img src="images/hood-fix.png?v=e0b30d4880" alt="A dashed box labeled One Vercel Sandbox for each fix, a private computer with a fresh copy of Klear (git clone), holds three cards joined by arrows. The Reproducer proves the bug: bugs only, it writes a test that fails because of the bug, in a real browser if it needs one (runReproducer). The Implementer changes the code: it reads, edits, and runs commands, all inside the sandbox (read_file, edit_file, run_command). Klear&#x27;s tests and build run: the whole test suite, then the production build (runChecks). Below the box, the Reviewer reads the diff, by default on a model from a different AI company than the Implementer&#x27;s (reviewChange). Then the ship rules decide: ship on its own, or wait for me (route() in lib/ship-route.ts)." width="650" height="838">

Everything inside the dashed box happens on that borrowed computer:

1. **Wren sets up the sandbox.** It [creates a Vercel Sandbox](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L60) named after our job, with 2 CPUs and a 30-minute limit. Then it copies Klear from GitHub with `git clone` and makes a new branch for the fix.
2. **The Reproducer proves the bug (bugs only).** The Reproducer [writes a test that should fail because of the bug](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/agent-steps.ts#L157). For visual bugs, Wren installs a headless browser (aka a browser with no window) in the sandbox first. Then Wren checks for itself that the test really fails. It [saves the browser's screenshots to Blob](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L358) and [posts the result on the GitHub issue](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L374).
3. **The Implementer changes the code.** The Implementer [gets tools that read, edit, and run commands](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/agent-steps.ts#L120). Every one of those tools [runs as a command inside the sandbox](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L197). It gets 40 model calls. If Copilot says "slow down," the workflow [sleeps for 65 seconds](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L175) and tries again, and nothing runs while it waits.
4. **Klear's tests and build run.** Wren [runs Klear's whole test suite and its production build](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L387) in the sandbox, then collects the **diff**, which is the list of lines that changed.

Then two more things happen outside of our box:

- **The Reviewer reads the diff.** [One more Copilot call](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L414), by default on a model from a different AI company than the Implementer's, so it isn't grading its own model's homework. If it finds problems, the Implementer gets another round, up to 2.
- **The test has to be untouched.** For a bug, Wren [checks that the test files are exactly the same as before](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L254) and that the test passes now. This rule is here because the Implementer once edited the test to make its own fix pass.

## Step 5: The Ship Rules Decide

Now Wren has a finished, reviewed change. The last question is whether it can go live without me:

<img src="images/hood-gates.png?v=4f4d69b917" alt="A green box, the ship rules, with seven checks: the Reviewer approved at low risk, Klear&#x27;s tests and build pass, 80 lines or fewer in 4 files or fewer, no protected files, UI changes may ship or it asks, auto-ship is on, and for a bug, it was reproduced and then passes. If any answer is no, an arrow leads to: waits for me, as a pull request. If all are yes, an arrow leads down to a blue box: ships on its own, through Vercel CI, then to production." width="650" height="445">

Every line in our green box has to say yes. That checklist is [plain code in `route`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/ship-route.ts#L12), with no AI in it, so it gives the same answer every time. If even one line says no, the change waits for me as a pull request, and Live shows exactly which lines said no under "Why it needs you."

## Step 6a: Going Live by Itself

When every line says yes, the change heads for the real website. It has to pass a few more checks on the way:

<img src="images/hood-ship.png?v=3aaa0d6747" alt="Six cards from top to bottom. Wren pushes a branch, never straight to main (pushCommit, git push). Vercel CI tests the branch: Klear&#x27;s tests, its build, and a smoke test of the preview (status: Vercel CI). If that fails, an arrow leads to a pull request for me to look at. If it passes, Wren moves main forward, only when nothing else landed on main meanwhile (PATCH /git/refs/heads/main). Production waits for CI: Deployment Checks keep the old version live until CI passes on main. If that fails, the change is held and the old one stays live. If it passes, Wren checks the real site: klear.kirupa.com/version.json shows the new commit (checkLive). Then the issue closes: Fixes #N closes it, and the context engine reindexes main (waitForReindex)." width="650" height="962">

Let's walk down the cards:

1. **Wren pushes a branch.** Wren [commits the change in the sandbox and pushes it to GitHub](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L453), on a branch made just for this fix. The commit message ends with `Fixes #N`, which will close the issue later.
2. **Vercel CI tests the branch.** Vercel sees the new branch and builds a preview of it. Then Vercel CI runs the three jobs that Klear's [`turbo.json`](https://github.com/kirupa/klear/blob/2a503079310a123dc2a696ebe9cae0034b6a016a/turbo.json) marks for CI: the tests, the build, and a smoke test against the preview. Vercel CI reports the result to GitHub as a status named "Vercel CI," and Wren [checks that status every 15 seconds](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L99). If it fails, the change becomes a pull request for me.
3. **Wren moves main forward.** Wren [asks GitHub to move main to this exact commit](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/github.ts#L160), with `force: false`. That only works if nothing else landed on main in the meantime. If something did, Wren opens a pull request for me.
4. **Production waits for CI.** Main moved, so Vercel builds the real site and Vercel CI runs again. Deployment Checks keep the old version live until CI passes on main. Wren [waits for both](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L297), reading GitHub's statuses for this commit.
5. **Wren checks the real site.** A green light isn't proof that visitors see the fix. So Wren [fetches `klear.kirupa.com/version.json` every 10 seconds](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L121) until it shows our commit.
6. **The issue closes.** The `Fixes #N` line is now on main, so GitHub closes the issue automatically. Then Wren [waits for the context engine to rebuild its map](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L144), so the next issue starts from the code that's live now. At the very end, Wren [gives the sandbox back](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L528).

On a one-line docs fix, all of this took under two minutes ([issue #13](https://wren-three-plum.vercel.app/?issue=13)).

## Step 6b: Waiting for Me

When any ship rule says no, a person decides. Here is what that looks like:

<img src="images/hood-ask.png?v=259278f029" alt="Three cards from top to bottom. Wren opens a pull request, with a preview that Vercel builds and Vercel CI&#x27;s result (POST /repos/kirupa/klear/pulls). The workflow pauses: it waits for me without running anything, for minutes or for days (createHook). I decide in Live: Approve, Revise, or Reject, and my note goes on the issue (resumeHook). Three arrows lead down to three outcomes. Approve: squash merge, then the same trip to production (PUT pulls merge). Revise: my note goes back to the Implementer for a new revision. Reject: close the pull request and delete the branch (PATCH pulls)." width="650" height="653">

From the top:

1. **Wren opens a pull request.** It [asks GitHub to open one](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L473), and Vercel builds a preview of it while Vercel CI tests it.
2. **The workflow pauses.** Wren [creates a hook](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L631), which is like a bookmark plus a buzzer, and the workflow goes to sleep. Nothing runs while it waits, whether that's minutes or days. Even redeploying Wren doesn't lose it.
3. **I decide in Live.** Clicking Approve, Revise, or Reject [presses the buzzer with `resumeHook`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/app/api/jobs/%5Bid%5D/decision/route.ts#L27), which wakes the workflow with my answer. My decision and my note also [go on the GitHub issue](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/replies.ts#L62), so GitHub keeps the whole conversation.

Then one of three things happens. **Approve** [squash-merges the pull request on GitHub](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L484) and follows the same trip to production as Step 6a, from step 4 on. **Revise** sends my note back to the Implementer for another try, up to 5 times. **Reject** [closes the pull request and deletes its branch](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L497).

## Watching It Happen

The Live page calls `/api/live?issue=N` every 1.5 seconds. That route reads the issue from GitHub and the jobs' files from Blob. Then [`buildStages`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/live-stages.ts#L217) sorts every line of the changelist into the stages you see, from "Issue opened" to "Context engine reindexes main."

Live doesn't keep any records itself. It only reads what the workflows wrote down, so what Live shows is what actually happened.

## Where the Keys Live

A few secrets make all of this work, and each secret stays in one place:

- `GITHUB_TOKEN` lives in Wren's Vercel project. It reads and writes Klear's issues, statuses, branches, and pull requests. It never gets written into the sandbox, and command output is scrubbed before it's logged.
- `COPILOT_GITHUB_TOKEN` lives in Wren's project, for model calls.
- `CRON_SECRET` lives in Wren's project, so only Vercel's timer can run the timer routes.
- `KLEAR_GITHUB_TOKEN` lives in Klear's project, and only the File a Bug function uses it.

The agents never see any of these. Each Copilot session can only call the tools Wren gave it, and anything else is refused.

## What One Issue Costs

The tokens for all of the model calls go into the changelist, so we can read what an issue cost rather than guess. [Issue #35](https://wren-three-plum.vercel.app/?issue=35), a dark-mode link color bug, went from filed to live in 4 minutes 35 seconds. Six agents took turns, using 130.4k tokens across 21 model calls.

The context engine is a big reason those numbers stay small. On my benchmark of ten changes, it cut the Implementer's tokens by 42%.

## Questions the Panel Might Ask

**Why check for issues rather than use a webhook?** When I built this, Vercel Authentication answered every request to Wren, so GitHub couldn't reach it. A one-minute timer plus the Live page's quick checks pick up an issue within seconds. The create-once file in Blob makes sure two checkers never triage the same issue twice.

**Why Vercel Workflow?** A fix takes minutes, and sometimes it waits days for me. Workflow saves after every step, retries a step that fails, sleeps without running anything, and pauses on a hook until I decide. I can even redeploy Wren in the middle of a job, and the job picks up where it left off.

**Why Blob and not a database?** Each of our jobs is one file that one workflow writes and the Live page reads. Blob's create-once write gives me the lock I need, and the code map is one file per commit. A database would have added a service without solving a problem I had.

**Why the Copilot SDK over the AI Gateway?** I wanted my Copilot subscription to pay for the models. The AI Gateway works with API keys, and a subscription doesn't come with one.

**What if a function crashes in the middle of a fix?** The workflow picks up at the step it was on. The sandbox is named after our job, so Wren finds the same computer with the same copy of Klear.

**What stops a bad change from reaching production?** Three separate checks. The ship rules decide whether a change may skip me. Vercel CI has to pass on the branch before main moves. Deployment Checks hold the real site until CI passes again on main. And even after all of that, Wren reads `version.json` before it calls anything shipped.

**What can an anonymous bug report make Wren do?** It can start triage and, if the issue is clear and low risk, a fix. That fix still has to pass every check above. The report can't ping anyone on GitHub, it can't skip triage, and it counts as a stranger's issue when triage is limited to collaborators.
