# How Wren Works Under the Hood

*17 December 2026*

Anybody with a good idea can build an app now. On December 15, Addy Osmani [built a 3D snowboarding game from a single prompt](https://x.com/addyosmani/status/2132737146096353512), with music, sound effects, a trailer, and a version that runs on his phone. That prompt didn't mention a game engine or a line of code. It described the game he wanted and how good it had to be.

The people building this way spend their day inside a coding agent, like Claude, Codex, or Copilot. They don't read diffs, and they don't think in pipelines. Once their app is live and the bug reports start coming in, they need help that talks to them in terms they already use: what broke, how it got fixed, whether the fix is safe to ship, and what it cost.

Agents that triage issues, fix them, test the fixes, and ship them around the clock can do that work. A set of agents working together like that is what people call an AI software factory. Today, though, setting one up and keeping an eye on it takes an engineer. Wren is my attempt at a software factory that someone non-technical can run.

Wren looks after Klear, the Markdown editor I write in, and it's the app you're reading this in right now. When someone reports a bug in Klear, a bunch of things are going to happen before our fix appears on klear.kirupa.com. The work gets passed from one helper to the next, and most of those helpers live on Vercel or GitHub.

In this document, we are going to follow one bug report all the way through. We will describe each helper in plain words first, and then we will look at its real name. 

Every time our bug report moves to a different service, there is a link to the exact code that makes the move, so you can check that each step happens the way we say it does. If you want more of the *why* behind Wren, the [TL;DR](?read=wren-tldr) covers that. This is the *how*.

Onwards!

## Our Trip in One Picture

Before we zoom in on any one part, here is our trip from start to finish, as follows:

<img src="images/hood-trip.png?v=d98181b261" alt="Six cards from top to bottom, joined by arrows. 1, someone files an issue on GitHub, from Klear&#x27;s File a Bug button, or from Wren&#x27;s chat (GitHub Issues). 2, Wren notices it: a timer checks every minute, and the Live page checks every few seconds (Vercel Cron and Vercel Blob). 3, three agents look at it: the Triager sorts it, the Scout plans it, and the Reviewer weighs the risk (Vercel Workflow and GitHub Copilot). 4, agents fix it in a private computer, a fresh copy of Klear where they edit the code and run the tests (Vercel Sandbox). 5, the ship rules decide: approved, low-risk, tested changes go on their own, and everything else waits for me (lib/ship-route.ts). 6, it goes live: tested again by Vercel CI, deployed, then checked on the real site (Vercel CI and Deployment Checks)." width="650" height="901">

Each card is one stop on our trip, and the blue chip under it names the service doing the work at that stop. We are going to walk down these cards one at a time, starting at the top.

## Meet the Helpers

Our trip uses a handful of services, and we will run into each of them a bunch of times. It is worth meeting all of them before we start, so here they are:

- A place that holds Klear's code and its list of things to fix. Each item on that list is an **issue**, and the place is **GitHub**. Wren never clicks around GitHub's website. It talks to GitHub through the **REST API** (a set of web addresses that programs call instead of pressing buttons).
- Little programs that wake up when someone visits their web address, do one job, and go back to sleep. These are **Vercel Functions**, and all of Wren's code runs this way at [wren-three-plum.vercel.app](https://wren-three-plum.vercel.app).
- A to-do list that remembers how far it got, even when the computer running it crashes. This is **Vercel Workflow**.
- A filing cabinet in the cloud, where every file has a name. This is **Vercel Blob**, and it is the only place Wren keeps its records.
- A brand new computer that Wren borrows for one fix and gives back afterward. This is **Vercel Sandbox**.
- The brains that read our bug and write our fix. These are AI models, and Wren reaches them through **GitHub Copilot** on my Copilot subscription.
- An inspector who runs Klear's tests before anything goes live. This is **Vercel CI**.
- A gate in front of the real website that stays closed until the inspector says yes. This is **Deployment Checks**.

There are two small notepads as well. **Global Config** holds Wren's settings, like which repo it watches and whether it is paused, and **Runtime Cache** remembers a small fact for a few seconds so Wren does not have to keep looking it up.

## Step 1: Someone Files an Issue

Our bug report can get into GitHub in three ways, and they look as follows:

<img src="images/hood-doors.png?v=a25cda7a3d" alt="Three cards side by side, each with an arrow down into one blue box. GitHub&#x27;s website: anyone opens an issue the usual way (github.com). Klear&#x27;s File a Bug: a Vercel Function files it, with no sign-in (POST /api/file-bug). Wren&#x27;s chat: Wren files the issue, then starts the fix (startFromRequest). All three arrows land on the blue box, Klear&#x27;s issues on GitHub: every change starts here, so GitHub keeps the record." width="650" height="350">

All three of these cards end in one blue box, and that box is Klear's list of issues on GitHub. Let's go through the cards from left to right. The first card is the easy one. Someone opens an issue on GitHub's website the usual way, and there is no Wren code involved at all.

The second card is Klear's File a Bug button. When we fill in its dialog, our browser [sends the title and description to `/api/file-bug`](https://github.com/kirupa/klear/blob/2a503079310a123dc2a696ebe9cae0034b6a016a/Web/public/app/ui/bug-report.js#L115), which is a Vercel Function in Klear's own project. That function then [asks GitHub to create the issue](https://github.com/kirupa/klear/blob/2a503079310a123dc2a696ebe9cae0034b6a016a/Web/api/file-bug.mjs#L70) with the label `from-klear`.

Why do we need a function in the middle? Creating an issue needs a GitHub **token**, and a token works like a house key. We can't hand our house key to every visitor's browser, so the function holds onto the key and does the creating itself.

Before the function does that, it checks that the request came from Klear's own page, that it is not a bot, and that one person is not sending a flood of reports.

The third card is Wren's chat. When I ask the chat for a change and do not name an issue, Wren [files one on GitHub first](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/start.ts#L62) with the label `wren:filed`. Because I already asked for our fix, this issue skips Steps 2 and 3 and goes straight to Step 4.

## Step 2: Wren Notices the Issue

As it turns out, GitHub does not ring Wren's doorbell when a new issue arrives. Wren has to go and check the mailbox itself, and it does that in two ways:

<img src="images/hood-notice.png?v=2bc0738187" alt="Two cards at the top: Vercel Cron calls /api/cron/triage every minute, and the Live page calls /api/live every 1.5 seconds. Both point down to: Wren asks GitHub what&#x27;s new, the issues opened since Wren started watching (GET /repos/kirupa/klear/issues). That points down to: Wren claims the issue. It creates jobs/issue-klear-N.json, and only the first caller can create it (Vercel Blob, allowOverwrite false). Two arrows lead down from there. In green, the first caller wins and starts the triage workflow (Vercel Workflow). In gray, anyone after that finds the file already exists, so it moves on." width="650" height="586">

We are going to look at the two cards at the top first, since they are those two ways. The first way is a timer. Every minute, Vercel calls [`/api/cron/triage`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/app/api/cron/triage/route.ts#L7) by itself, and this is a **Vercel Cron** schedule that lives in Wren's [`vercel.json`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/vercel.json). That route checks a secret password first, so nobody but Vercel's timer can run it.

The second way is the Live page. While someone has Wren's Live page open, it calls `/api/live` every 1.5 seconds, and each of those calls [also checks for new issues](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/app/api/live/route.ts#L29). This is why a new issue appears within a few seconds during a demo instead of within a minute.

Both of these paths end up in one piece of code, [`triageNewIssues`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage.ts#L27). It reads Wren's settings and then [asks GitHub for the issues opened since Wren started watching](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/github.ts#L119). It skips any issue that is labeled `wren:skip`, `wren:triaged`, or `wren:filed`.

Now, take a look at the lock card in the middle. Our timer and our Live page can both find one new issue at the exact same moment, kinda sorta like two kids reaching for the last cookie.

We only want one of them to get it! So Wren [creates a file named after the issue in Blob](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage.ts#L66) with `allowOverwrite: false`, and Blob only lets the first caller create that file. Whoever wins [starts the triage workflow](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage.ts#L67). Everyone else finds that the file already exists, and they move on.

## Step 3: Three Agents Look at It

Triage runs as a Vercel Workflow, so let's first look at what a workflow does for us. Think of a video game that saves after every level. If our game crashes in level 3, we do not replay levels 1 and 2, for we start again at level 3. A workflow is a list of **steps** that saves after each step, and here is what that looks like when something goes wrong:

<img src="images/hood-replay.png?v=9ecaffcbcc" alt="Two rows of three steps. The first try: step 1, read the issue, saved. Step 2, write the briefing, saved. Step 3, the function crashes. After the crash, Workflow runs it again: steps 1 and 2 are skipped because they were already saved, and step 3 runs and the work carries on." width="650" height="428">

In the top row, steps 1 and 2 finished and were saved, and then the function crashed during step 3. In the bottom row, Workflow ran it again. It skipped steps 1 and 2 because their results were already saved, and it ran step 3 one more time. In Wren's code, the [workflow function](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage.ts#L13) is marked `"use workflow"`, and each step it calls is marked `"use step"`. A step that fails also gets retried automatically.

Each step also writes what it did into our issue's file in Blob. That file is the **changelist**, and it is what the Live page shows.

With that in mind, let's walk through triage, which has seven steps. First, Wren [asks GitHub for the issue's title and text](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L22). Next, the context engine [writes a short guide to the code this issue is about](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/engine-steps.ts#L49), which we will look at more closely in a few moments.

Now our three agents take their turns. The Triager makes [one model call through Copilot](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L37) and says what kind of issue this is, how urgent it is, and whether it is clear.

Next, the Scout opens [another Copilot session](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L173), this time with the context engine's search tools, and finds the files and lines that need to change (it gets at most 12 model calls to do this).

The Reviewer will then make one more model call, rate the risk, and recommend what to do: start, ask for more detail, ask me, or do not do it at all.

Once our agents are done, Wren [comments on the GitHub issue and adds labels](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/triage-steps.ts#L131), so anyone reading the issue can see what our agents found.

The last step is a decision. A [plain-code checklist](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/triage-policy.ts#L39) asks whether the issue is clear, small, and low risk, and whether the Reviewer says to start. If all of the answers are yes, Wren [starts a new workflow for the fix](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/start.ts#L50). If any answer is no, our issue waits for me in Live.

### The Context Engine: Wren's Map of the Code

Before our agents read a single word, they get a map of the code. That map is built ahead of time and kept up to date as follows:

<img src="images/hood-engine.png?v=4f4a425dcf" alt="Five cards from top to bottom. Every minute, has main moved? If Klear&#x27;s main branch has a new commit, the engine builds a new index for it (Vercel Cron, GET /commits/main). Download Klear at that commit: GitHub sends the whole repo as one zipped file (GET /repos/kirupa/klear/tarball/sha). Build one search file: a SQLite database with every file, full-text search, symbols, and who imports what (node:sqlite, FTS5 trigram). Save it: one file per commit, and a small note that says which file is current (Vercel Blob, Runtime Cache). Agents ask it questions: each question is a quick lookup in a copy of that file on the function&#x27;s own disk (search_code, ranked_search, find_symbol)." width="650" height="780">

We will start at the top card. Once a minute, a second Vercel Cron schedule [asks GitHub for the newest commit on Klear's main branch](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/refresh.ts#L24). A **commit** is one saved change to the code, and it has a long ID called a **SHA**.

When main has a new commit, GitHub [sends all of the repo at that commit as one zipped file](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/snapshot.ts#L10) (aka a tarball), so there is no full git copy and no sandbox involved.

From that zipped file, Wren builds one SQLite database. It holds all of Klear's text files, a [full-text search index](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/build.ts#L88), the name and line number of each function, and a record of who imports what. Secrets and build output never go in. Wren then [saves that database in Blob](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/context-steps.ts#L7), one file per commit, along with a small note that says which file is current. Runtime Cache remembers that note for 30 seconds.

When an agent asks its first question, Wren [downloads the database to the function's own disk](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/store.ts#L72). From then on, each question is a quick lookup on that disk, with no trip over the network.

There is one more detail that is really worth knowing if someone asks about AI search. Copilot does not offer an embedding model, so Wren does not search by meaning. Our [ranked search](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/engine/query.ts#L90) scores each file by how well its words match the question, using a classic method called BM25.

### One Model Call, Step by Step

All of our agents talk to their model through one function, so it is worth seeing a single call up close. A model call is a lot like phoning a smart friend who can say, "Hang on, read me page 12 of that book," and then give us an answer once they have heard it. The call looks as follows:

<img src="images/hood-model.png?v=4e58a9adf7" alt="Two tall boxes. On the left, Wren: a Vercel Function with the Copilot SDK inside. On the right, GitHub Copilot: the model, paid for by my Copilot subscription. Four arrows go back and forth between them, top to bottom. 1, the prompt goes from Wren to Copilot. 2, Copilot answers run search_code, and picks a tool. Wren runs the tool, and 3, sends the results back. 4, Copilot sends the answer, and Wren counts the tokens it used." width="650" height="425">

We read the arrows from top to bottom. To send the prompt, Wren's function [starts the Copilot runtime inside itself](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L25), signed in with my Copilot token. It [opens a session](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L108) with Wren's own instructions and a short list of tools, and Copilot is refused anything that is not on that list.

Next, Copilot picks a tool, such as `search_code`, and asks Wren to run it. Copilot [calls back into Wren's own code for that tool](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L87), and Wren sends the results back. This back-and-forth can repeat a bunch of times in one turn. When Copilot is done, it sends its answer. If Wren needs a tidy answer (like the Triager's), it asks for JSON in a fixed shape and checks the shape before using it.

During all of this, Wren [listens for Copilot's usage reports](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L132) and adds up the tokens from each model call. A **token** here is a small piece of a word, and it is how model usage gets measured. In our case, this is how Live knows the token counts it shows.

## Step 4: Agents Fix It in a Private Computer

In this step, we are going to see where our fix actually gets written. A fix needs an actual copy of Klear to change and test, so Wren borrows a brand new computer for each fix and gives it back at the end, and what happens there looks as follows:

<img src="images/hood-fix.png?v=e0b30d4880" alt="A dashed box labeled One Vercel Sandbox for each fix, a private computer with a fresh copy of Klear (git clone), holds three cards joined by arrows. The Reproducer proves the bug: bugs only, it writes a test that fails because of the bug, in a real browser if it needs one (runReproducer). The Implementer changes the code: it reads, edits, and runs commands, all inside the sandbox (read_file, edit_file, run_command). Klear&#x27;s tests and build run: the whole test suite, then the production build (runChecks). Below the box, the Reviewer reads the diff, by default on a model from a different AI company than the Implementer&#x27;s (reviewChange). Then the ship rules decide: ship on its own, or wait for me (route() in lib/ship-route.ts)." width="650" height="838">

For now, let's focus on the dashed box. Everything inside it happens on that borrowed computer. To set it up, Wren [creates a Vercel Sandbox](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L60) named after our job, with 2 CPUs and a 30-minute limit. It copies Klear from GitHub with `git clone` and makes a new branch just for this fix.

When our issue is a bug, the Reproducer goes first. It [writes a test that should fail because of the bug](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/agent-steps.ts#L157), and for visual bugs, Wren installs a headless browser (aka a browser with no window) in our sandbox before it starts.

Wren does not take the Reproducer's word for it, though. It runs our test itself to make sure it really fails. Next, it [saves the browser's screenshots to Blob](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L358) and [posts the result on the GitHub issue](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L374).

Now the Implementer changes the code. It [gets tools to read, edit, and run commands](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/agent-steps.ts#L120), and each of those tools [runs as a command inside our sandbox](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L197). The Implementer gets 40 model calls. If Copilot tells us to slow down, our workflow [sleeps for 65 seconds](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L175) and tries again, and nothing runs while it waits.

Once the Implementer is done, Wren [runs Klear's whole test suite and its production build](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L387) inside our sandbox. It then collects the **diff** (the list of lines that changed).

Two more things happen outside of our box. The Reviewer makes [one more Copilot call](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L414) to read our diff, and by default it uses a model from a different AI company than our Implementer's, so it is not grading its own model's homework. If it finds problems, the Implementer gets another round, up to 2.

For a bug, Wren will also [check that our test files are byte-for-byte the same as before](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L254) and that our test passes now. This rule is here because the Implementer once edited our test to make its own fix pass!

### Is This the Same Copilot as the Desktop App?

Our Implementer writes real code, so a fair question is whether it is the same Copilot I use in the GitHub Copilot desktop app. The answer is yes and no. The part that does the thinking is the same, and the part that touches files is different. That difference is what lets our fixes happen in the cloud. Here is how the two line up:

<img src="images/hood-sdk.png?v=812464da27" alt="A blue card across the top: the same Copilot runtime, which talks to the models, runs the back-and-forth with tools, and reports the tokens (Copilot CLI runtime). Two arrows lead down to two cards. On the left, the Copilot desktop app: Copilot's own tools edit files and run commands on my Mac (Copilot CLI sessions). On the right, Wren: Copilot gets only Wren's tools, and they run in a Vercel Sandbox (mode empty)." width="650" height="396">

Let's start at the top of our picture. The desktop app runs a Copilot CLI session for each task, and the [Copilot SDK](https://github.com/microsoft/copilot-sdk) ships that same Copilot CLI runtime as a library. The runtime is what makes an agent an agent. It sends our prompt to a model, reads the reply, runs whatever tool the model asks for, sends the result back, and keeps going until the model says it is done. Wren [loads the runtime right inside its Vercel Function](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L36), so there is no separate program to install or keep running.

Now let's look at the two cards at the bottom. In the desktop app, Copilot comes with its own built-in tools, so it can read and edit files, run shell commands, and use git on my Mac, in the folder I picked. Wren starts the runtime in [`"empty"` mode](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L34), which the SDK describes as its mode for servers. In this mode, Copilot has no built-in tools at all. It can think, but it can't touch anything until we hand it some tools.

So, we hand it ours. Wren [turns each of its own tools into a Copilot tool](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L89), like `read_file`, `edit_file`, and `run_command`, and each one [runs as a command inside our sandbox](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L197). When the model asks to edit a file, the runtime calls Wren's code, and Wren makes that edit on the sandbox's copy of Klear. Any tool that isn't on our list gets [refused](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L119).

This is why we don't need to install a full coding agent in the cloud. The SDK gives us all of the parts that make an agent work:

- The back-and-forth between the model and the tools, which keeps going until the job is done.
- Models from Anthropic, OpenAI, and Microsoft, all paid for by my Copilot subscription, with no API keys to manage.
- A way to [ask for an answer in a fixed JSON shape](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L161), which the Triager and the Reviewer both use.
- A [token report after every model call](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L138), which is how Live knows what each fix used, and a way to [stop a session](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/copilot.ts#L148) once an agent uses up its model calls (40 for the Implementer).

Wren supplies the rest: the tools that work inside a sandbox, and the rules for what each agent is allowed to do.

There is one tradeoff with doing it this way. Our tools are a lot simpler than the ones built into Copilot. For example, our [`edit_file`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L176) replaces one exact piece of text, and that text has to show up exactly once in the file. If the model gets it slightly wrong, the edit fails, and the model has to read the file and try again. In return, every tool call shows up in Live, and our agents can never reach anything outside of their sandbox.

## Step 5: The Ship Rules Decide

At this point, Wren has a finished, reviewed change. The last question we are going to answer is whether it can go live without me, and this checklist decides that:

<img src="images/hood-gates.png?v=b2c8e93845" alt="A green box, the ship rules, with six checks: the Reviewer approved at low risk, Klear's tests and build pass, no protected files, UI changes may ship or it asks, auto-ship is on, and for a bug, it was reproduced and then passes. If any answer is no, an arrow leads to: waits for me, as a pull request. If all are yes, an arrow leads down to a blue box: ships on its own, through Vercel CI, then to production." width="650" height="413">

Every line in our green box has to say yes. This checklist is [plain code in `route`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/ship-route.ts#L12), with no AI in it, so it gives the exact same answer each time we ask. If even one line says no, our change waits for me as a pull request, and Live shows the lines that said no under "Why it needs you."

## Step 6a: Going Live by Itself

When all of the lines say yes, our change heads for the real website. It has to pass a few more checks on the way, and those checks look as follows:

<img src="images/hood-ship.png?v=3aaa0d6747" alt="Six cards from top to bottom. Wren pushes a branch, never straight to main (pushCommit, git push). Vercel CI tests the branch: Klear&#x27;s tests, its build, and a smoke test of the preview (status: Vercel CI). If that fails, an arrow leads to a pull request for me to look at. If it passes, Wren moves main forward, only when nothing else landed on main meanwhile (PATCH /git/refs/heads/main). Production waits for CI: Deployment Checks keep the old version live until CI passes on main. If that fails, the change is held and the old one stays live. If it passes, Wren checks the real site: klear.kirupa.com/version.json shows the new commit (checkLive). Then the issue closes: Fixes #N closes it, and the context engine reindexes main (waitForReindex)." width="650" height="962">

We will walk down these cards from the top. First, Wren [commits our change in our sandbox and pushes it to GitHub](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L453) on a branch made just for this fix. The commit message ends with `Fixes #N`, which is going to close our issue later.

Vercel sees the new branch and builds a preview of it. Next, Vercel CI runs the three jobs that Klear's [`turbo.json`](https://github.com/kirupa/klear/blob/2a503079310a123dc2a696ebe9cae0034b6a016a/turbo.json) marks for CI: the tests, the build, and a smoke test against the preview. Vercel CI reports its result to GitHub as a status named "Vercel CI," and Wren [checks that status every 15 seconds](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L99). If CI fails, our change becomes a pull request for me.

When CI passes, Wren [asks GitHub to move main to this exact commit](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/github.ts#L160) with `force: false`. This only works if nothing else landed on main in the meantime, and if something did, Wren opens a pull request for me.

Because main moved, Vercel builds the real site and Vercel CI runs one more time. Deployment Checks keep the old version live until CI passes on main, and Wren [waits for both](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L297) by reading GitHub's statuses for our commit.

A green light still is not proof that visitors are seeing our fix. So Wren [fetches `klear.kirupa.com/version.json` every 10 seconds](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L121) until it reports our commit. Our `Fixes #N` line is now on main, so GitHub closes the issue automatically. Wren then [waits for the context engine to rebuild its map](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L144), so the next issue starts from the code that is live right now. At the very end, Wren [gives our sandbox back](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L528).

On a one-line docs fix, all of this took under two minutes ([issue #13](https://wren-three-plum.vercel.app/?issue=13)). We are done!

## Step 6b: Waiting for Me

When any ship rule says no, a person decides (in our case, that person is me). Here is what that looks like:

<img src="images/hood-ask.png?v=259278f029" alt="Three cards from top to bottom. Wren opens a pull request, with a preview that Vercel builds and Vercel CI&#x27;s result (POST /repos/kirupa/klear/pulls). The workflow pauses: it waits for me without running anything, for minutes or for days (createHook). I decide in Live: Approve, Revise, or Reject, and my note goes on the issue (resumeHook). Three arrows lead down to three outcomes. Approve: squash merge, then the same trip to production (PUT pulls merge). Revise: my note goes back to the Implementer for a new revision. Reject: close the pull request and delete the branch (PATCH pulls)." width="650" height="653">

First, Wren [asks GitHub to open a pull request](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L473), and Vercel builds a preview of it while Vercel CI tests it. Next, Wren [creates a hook](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/change.ts#L631), which is a bit like a bookmark with a buzzer attached, and our workflow goes to sleep. Nothing runs while it waits, whether that is a few minutes or a few days, and even redeploying Wren does not lose it.

When I click Approve, Revise, or Reject in Live, Wren [presses the buzzer with `resumeHook`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/app/api/jobs/%5Bid%5D/decision/route.ts#L27), which wakes our workflow up with my answer. My decision and my note also [go on the GitHub issue](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/replies.ts#L62), so GitHub keeps all of the conversation.

What happens next depends on the button I pressed. Approve [squash-merges the pull request on GitHub](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L484) and then follows Step 6a's path to production, from the moment main moves. Revise sends my note back to the Implementer for another try, up to 5 times. Reject [closes the pull request and deletes its branch](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/workflows/steps.ts#L497).

## Watching It Happen

The Live page calls `/api/live?issue=N` every 1.5 seconds. That route reads our issue from GitHub and the jobs' files from Blob. Then [`buildStages`](https://github.com/kirupa/wren/blob/bc2ed581eff9bef3547e151d9b70d19576d73376/lib/live-stages.ts#L217) sorts each line of our changelist into the stages we see, from "Issue opened" all the way to "Context engine reindexes main."

Live does not keep any records itself. It only reads what our workflows wrote down. This means that what Live shows is what actually happened.

## Where the Keys Live

A few secrets make all of this work, and each secret stays in one place:

- `GITHUB_TOKEN` lives in Wren's Vercel project. It reads and writes Klear's issues, statuses, branches, and pull requests. It never gets written into our sandbox, and command output is scrubbed before it is logged.
- `COPILOT_GITHUB_TOKEN` lives in Wren's project, for the model calls.
- `CRON_SECRET` lives in Wren's project, so only Vercel's timer can run the timer routes.
- `KLEAR_GITHUB_TOKEN` lives in Klear's project, and only the File a Bug function uses it.

The agents never see any of these. Each Copilot session can only call the tools Wren gave it, and anything else is refused.

## What One Issue Costs

The tokens for all of the model calls go into the changelist, so we can read what an issue cost rather than guess. [Issue #35](https://wren-three-plum.vercel.app/?issue=35), a dark-mode link color bug, went from filed to live in 4 minutes 35 seconds. Six agents took turns, and they used 130.4k tokens across 21 model calls.

The context engine is a big reason those numbers stay small, for on my benchmark of ten changes, it cut our Implementer's tokens by 42%.

## Questions the Panel Might Ask

These are the questions I would expect, with short answers.

**Why check for issues rather than use a webhook?** When I built this, Vercel Authentication answered all of the requests to Wren, so GitHub could not reach it. A one-minute timer plus the Live page's quick checks pick up an issue within seconds, and the create-once file in Blob makes sure two checkers never triage the same issue twice.

**Why Vercel Workflow?** A fix takes minutes, and sometimes it waits days for me. Workflow saves after each step, retries a step that fails, sleeps without running anything, and pauses on a hook until I decide. I can even redeploy Wren in the middle of a job, and the job picks up right where it left off.

**Why Blob and not a database?** Each of our jobs is one file that one workflow writes and the Live page reads. Blob's create-once write gives me the lock I need, and the code map is one file per commit. A database would have added a service without solving a problem I had.

**Why the Copilot SDK over the AI Gateway?** I wanted my Copilot subscription to pay for the models. The AI Gateway works with API keys, and a subscription does not come with one.

**What if a function crashes in the middle of a fix?** Our workflow picks up at the step it was on. Our sandbox is named after our job, so Wren finds that computer again, with its copy of Klear still on it.

**What stops a bad change from reaching production?** There are three separate checks. The ship rules decide whether a change may skip me, Vercel CI has to pass on the branch before main moves, and Deployment Checks hold the real site until CI passes again on main. Even after all of that, Wren reads `version.json` before it calls anything shipped.

**What can an anonymous bug report make Wren do?** It can start triage, and if the issue is clear and low risk, a fix. That fix still has to pass all of the checks we just talked about. The report cannot ping anyone on GitHub, it cannot skip triage, and it counts as a stranger's issue when triage is limited to collaborators.

## Wrapping Up

Ok! It is time to wrap things up. What we just did was follow one bug report from the moment someone filed it to the moment our fix was live.

Along the way, our bug report passed through GitHub, a timer, a lock in Blob, two workflows, three agents and their model calls, a borrowed computer, a checklist, Vercel CI, a gate, and finally a quick look at the real site to make sure our fix is really there.

Each step writes down what it did, and each decision about shipping is made by plain code. This means that when something goes wrong, we can read exactly what happened and why. The one honest gap is that Wren only knows about GitHub today, so a team that lives in Linear would need one more way in.

And with that, you know more about Wren's insides than Wren does. It just follows the steps!
