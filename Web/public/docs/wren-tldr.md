# Wren

*15 December 2026*

> **TL;DR:** Jump straight to the [Friction Log](#friction-log).

Anybody with a good idea can build apps now. Vibe-coded apps aren't "bad" anymore. The models have gotten so much better that the right prompt, one that defines the goals and what a great solution looks like, is all that is needed. There's no need for technical knowledge or even nudges about internal details.

> **Example: Shred the Halls**
> Addy Osmani recently built [Shred the Halls](https://x.com/addyosmani/status/2132737146096353512), a 3D Christmas snowboarding game, with Claude Code. Here is the prompt he gave it:
> ```
> Build a 3D Christmas snowboarding game where I can ride as Clawd.
> Start on a sunny summit and finish in a village under the northern
> lights. Carving should feel fast and big jumps should feel huge. It
> has to work on my phone. Play it yourself, then cut me a trailer.
>
> Keep in mind that I need this to have an incredibly high bar for
> detail and quality. I want the sound effects and the music to be
> amazing.
> ```
> There's nothing in that prompt about game engines, 3D math, or how to make a game run well on a phone. Addy described the game he wanted and how good it had to be. Below are the start and the finish of what he got back, taken from the trailer Claude made for him ([image source](https://x.com/addyosmani/status/2132737146096353512)):
>
> <img src="images/shred-the-halls.jpg?v=6c1c7093aa" alt="Two frames from the Shred the Halls trailer. In the top frame, Clawd, a blocky orange character in a Santa hat, snowboards down a sunny, snowy slope with jagged mountains, pine trees, and a cable car behind him. In the bottom frame, it is night, the northern lights glow green and purple over the mountains, and Clawd rides into a village of wooden chalets strung with Christmas lights, toward a glowing star." width="650" height="555">
>
> Clawd starts on a sunny summit and finishes in a village under the northern lights, just like the prompt asked. Claude even played its own game to check it, and it made 36 runs down the mountain for Addy's writeup. This is what I mean when I say the old way of building software has changed.

In this world, for this sophisticated non-technical user, software factories need to work. They need to work intuitively at the level of abstraction the user is familiar with, and they need to run efficiently so they don't get in the way or become prohibitively costly when people are relying on their apps to just keep working.

Now, let's shift towards software factories for a moment. Shipping software has always followed the same timeless steps: triage an issue, plan a change, write the code, test it, review it, and deploy it. Today, we can hand each of those steps to AI agents that run 24/7. A set of agents working together this way is what people call an AI software factory, and software factories are all the rage these days.

What doesn't have an elegant solution yet is everything around those agents:

- Your primary developer interface is your coding agent, like Claude, Codex, or Copilot. Behind the scenes, the source of truth for your app can be GitHub, Linear, or something custom that the agent built just for you. We need to ensure our software factory works in all of these situations. Today, there is no one place to see what each agent did and what it cost, or to step in when something goes sideways.
- You describe what you want in plain words, and you rarely look at the code yourself. The factory's agents, though, only see the code. The reasons behind it, like the goals you described, how the app should look and feel, and what broke last week, are scattered across old prompts, pull requests, design notes, and error reports. Without them, the agents spend a lot of tokens searching and still hand back changes that only partly do what you asked for.
- You probably don't read diffs, so you can't be the one who checks every change. There's also no simple way to tell the factory which changes may ship on their own in terms you care about, like "docs fixes can go live, but anything that changes how the app looks waits for me." So you either approve every change without really reviewing it, or you let changes through and hope the tests catch the rest.

I ran into these problems myself while working on my own software factory for [kirupa.com](https://www.kirupa.com), and Wren is how I solved them on Vercel's stack.

## Meet Wren

Here is [Wren](https://wren-three-plum.vercel.app/), running live on Vercel and watching Klear's GitHub issues:

<img src="https://www.kirupa.com/temp/images/wren_live_watching.png?v=36fcd1cc94e8" alt="Wren's Live tab in a browser window at wren-three-plum.vercel.app, for kirupa/klear, with Auto-ship on. A pulsing blue dot sits above the heading Watching kirupa/klear for new issues, which says to open an issue on GitHub and it appears within a few seconds, then the agents take their turns from triage to a fix running in production, and each step shows what it did. Below a button, Open a new issue on GitHub, the policy line reads: triage on, auto-fix on for clear, low-risk issues, auto-ship on, up to 80 lines in 4 files at low risk, and Vercel CI gates production. Recent issues lists eight: #32, an alternate Paper background, shipped; #31, README names a browser scenario that doesn't exist, shipped; #30, say how to run one browser scenario, shipped; #22, Format menu runs off the bottom of a short window, needs you; and #20, #18, #16, and #13, all shipped." width="650" height="553">

Wren is a control plane that gives someone (right now, just me) visibility into what my software factory is doing. One can see the current status of tasks, follow-up on items that require human input, customize settings, and chat with the "factory" directly from within Wren itself.

What you are seeing is a live version of Wren that works on the codebase for [Klear](https://klear.kirupa.com/), the Markdown editor I write in. It is also the editor you are reading this document in right now.

So far, Wren has fixed and shipped 10 of Klear's issues, from small README updates to a new Paper background and brighter link colors in dark mode. Here is roughly what those 10 fixes cost:

- **AI tokens:** about 4.5 million tokens in all. The first four fixes ran on free models through the AI Gateway, and they account for about 3.5 million of those tokens. The last six used about 1 million tokens on Copilot models like Claude Sonnet 5.5 and GPT-6.2 Sol, which my Copilot subscription already covers. If I paid Claude Sonnet-class API prices for them instead, they would come to roughly $1.34.
- **Vercel:** about $14 since I started on December 12 ($12.14 for Wren and $1.61 for Klear, from my [Vercel usage page](https://vercel.com/kirupas-projects/~/usage)). That number also includes my own builds and all of the eval runs, so the 10 fixes cost a good bit less than that. The biggest line item is Sandbox memory ($4.92), which is where each fix gets its own private copy of Klear to work in.

Wren is for a solo builder or a small team with a live product and a steady trickle of small issues, like copy fixes, docs updates, little bugs, and UI tweaks. Klear existed before this project, and Wren is the new part I built for this exercise.

## What Does Wren Do?

Wren takes on each of those three gaps:

### Centralized Control Plane

Wren puts all of the factory's work in one place, and GitHub issues are the record of that work. Every change has an issue. When I ask Wren's chat for a change, the chat [files a GitHub issue for it first](https://github.com/kirupa/wren/blob/03b14dc49f42afc6ed8687ae8b8598aac4b7a2a9/lib/start.ts#L55-L98), and anything I tell Wren about an issue (a reply to triage, an approval, or something a chat conversation settled) gets posted on that issue. That way, GitHub keeps the whole conversation. Each change runs as a Vercel Workflow, and the Live view follows it from the issue all the way to production. It shows which agent took each turn, the model it used, and the tokens it spent. Here is the record for [issue #13](https://wren-three-plum.vercel.app/?issue=13), which asked for one line in a README, condensed:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_timeline.png?v=2d54eeb3e936" alt="A timeline for Klear issue #13. 12:11:43, the issue is filed, asking to add the Node version to the README. 12:12:32, Wren notices it, 49s later, on its schedule. 12:13:14, the Triager, Scout, and Reviewer have all taken a turn and commented. 12:13:15, the fix starts by itself: a minor, low-risk docs change. 12:26:38, the Reviewer asks for a fix: a missing blank line before a table. 12:28:43, the Reviewer approves, and all 508 tests pass. 12:28:45, the fix is pushed to main, and Fixes #13 closes the issue. 12:29:02, it's live on klear.kirupa.com after Vercel's production deploy. 12:30:05, the context engine is reindexed, so agents now see the change." width="650" height="529">

When a job needs me, I can approve, revise, or reject it right in the Live view, and Wren posts my decision back to the GitHub issue. Wren picked up [issue #30](https://github.com/kirupa/klear/issues/30) just 8 seconds after I filed it, and the fix was live 1 minute 54 seconds later. That fix used 45,500 tokens over 11 model calls.

### Handling Missing Context

Wren's context engine is an agent-optimized version of everything a change depends on, like source and history from GitHub, the design system, specs, emails, and tickets:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_engine.png?v=ec130f7d45be" alt="Top to bottom. Klear's main branch is rebuilt into a new index whenever a commit lands. The index is one SQLite file per commit, kept in Blob, with six tables (files, fts, symbols, refs, chunks, and meta) and 60-line chunks for ranked search: 421 source files, 1,946 chunks, and 17MB, built in about 2 seconds. Beside the source files sits added context, the ROFL Design System condensed into six sections: color and themes, accessibility, motion, type and spacing, component states, and UI copy. On top of the index sit eight read-only tools (search_code, ranked_search, find_symbol, outline, read_file, list_dir, follow_references, and who_references) and an edit map, the briefing, with files, exact lines, tests, and design rules. The six agents start from the edit map and ask the tools for anything it misses." width="650" height="846">

The engine is re-indexed whenever a commit lands. Before an agent's first model call, it gets an edit map (the exact files and lines it needs to change), so it can go straight to the work. Today the engine holds Klear's source and its design rules, and other sources plug into the same index.

The context engine cut the Implementer's tokens by **42%**. Across ten changes to Klear, each run four times with the engine and four times without it, the tokens went from 1.33 million to about 778,000, and the work took 12% less time. Here are the tokens the Implementer used on each change, averaged over the four runs:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_context.png?v=2e5f5082cbec" alt="Ten changes to Klear, from a button rename to a focus mode, each run four times with the context engine off and four times with it on. Each row shows the mean tokens the Implementer used on its first pass, engine off in gray and engine on in blue, with the change on the right: Rename a button (copy), 12,716 off and 12,213 on; README shortcut table (docs), 44,228 off and 39,159 on; Accent welcome title (visual), 37,147 off and 16,087 on; Toolbar focus rings (visual, accessibility), 99,459 off and 63,652 on; Word Count dialog (feature), 135,051 off and 125,854 on; Accent block quotes (visual), 48,756 off and 19,389 on; Menu open animation (motion), 23,172 off and 24,376 on; Clear Formatting (logic, with a test), 235,154 off and 108,231 on; Compact toolbar (visual feature), 303,000 off and 184,884 on; Focus mode (feature, with a test), 392,264 off and 184,104 on. All ten together: 1,330,947 tokens off and 777,949 on, -42%. Each row's two bars share one scale." width="650" height="773">

> **Note: Why did the menu animation cost more?**
> The menu animation used 5% more tokens with the context engine (24,376 against 23,172). It is a small job of about five model calls, and plain `git grep` finds the menu's animation code right away. With the engine on, the Implementer starts from a briefing that also quotes the design system's motion rules, and that briefing is sent again with every model call. The engine saved it less than one call on average (4.2 against 5), and it read a few more lines (76 against 52), so the extra text cost more than the call it saved.

The engine roughly breaks even on the smallest changes. It also made the work cheaper without making first attempts better, since the Reviewer approved 13 of 40 runs without it and 11 of 40 with it. Both sides of every comparison used the same Implementer and the same models, so the chart measures the context engine itself.

### Specifying Rules for a Safe Change

In Wren, every part of the rule for a safe change is a setting:

<img src="images/wren-ship-rules.png" alt="Wren's Ship rules card for kirupa/klear, marked defaults: a change ships to production on its own only when it meets every rule below, and anything else becomes a pull request that waits for you. Let small changes ship on their own is checked. Most changed lines, 80. Most files, 4. Reviewer's risk rating, low risk only. Changes that affect the UI, can ship on their own. Checked: the Reviewer has to approve it, the repo's tests and build have to pass, Vercel CI has to pass on a branch before main moves, and a bug fix needs a test that failed before it and passes after it, unchanged. What counts as UI lists Web/public/css/, Web/public/app/ui/, Web/public/index.php, *.css, *.svg, and *.html. Paths that always need me lists vercel.json, Web/vercel.json, turbo.json, Web/turbo.json, package.json, Web/package.json, package-lock.json, and more. Under Starting a fix on its own, start a fix after triage when the issue is clear, small, and the Reviewer recommends it is checked." width="650" height="652">

I pick the most lines and files, the highest risk the Reviewer may give, whether UI changes may ship or always wait for me, and which paths always need me. I also pick whether the Reviewer's approval, the tests, Vercel CI, and a bug's reproduction are required. A change that meets every rule ships to production by itself, and anything else becomes a pull request that waits for me.

Klear's defaults are strict: low risk only, at most 80 lines in 4 files, no protected files, and all of the requirements turned on. This means that a bug fix also needs a test that failed before the fix and passes once the fix is in, unchanged.

Wren has already refused to ship [a fix](https://github.com/kirupa/klear/pull/28) that passed Vercel CI, because it was 824 lines and it edited the test that proves it. On [issue #20](https://github.com/kirupa/klear/issues/20), the Reproducer's test failed on the bug, and the Reviewer caught a first fix that missed a case.

## What Did I Leave Out?

Wren does one kind of work for one repo. It handles the steady trickle of small changes that a test can check, like a docs fix or a small UI bug. To keep it to that, there are a few things I chose not to build:

- Wren doesn't build big features or make design calls. When an issue asks for one, Wren scopes it in a comment on the issue and leaves the decision to a person.
- Wren looks after one repo, Klear, and it has one user, which is me. Anyone who uses Wren today is acting as me.
- Wren works from GitHub issues, and when I ask its chat for a change, the chat files a GitHub issue first. Wren doesn't connect to Linear yet, and Linear would be one more place for issues to come from.
- There are no accounts and no billing. Wren counts the tokens every agent uses, but nothing charges for them.

If I had to cut Wren down to just one piece, I would keep the ship rules and the Live view. The ship rules decide which changes can go live without a person looking at them, and the Live view shows why each change went the way it did.

## Why Should Vercel Build This?

As development gets democratized, the people building on Vercel will include a much larger group who have never worked with a dashboard full of serverless primitives like Functions, Blob, and Global Config. Those builders think about their product in plainer terms: what is being worked on, what needs them, and what went live. They will want a place to manage their software factory that matches that view of the world.

Today, setting up a software factory takes a certain degree of sophistication. The primitives for running one already exist on Vercel, and eve's [Foreman template](https://vercel.com/kb/guide/eve-software-factory) gives the agents a structure for each "station" of activity. Someone still has to wire all of it together, though, so adoption of Vercel's software factory will come down to how good the UX and onboarding are.

That is why friction-free onboarding to the software factory should be our P0. A new builder should be able to connect a repo, say in plain words which changes may ship on their own, and watch their first issue go live, all without learning Workflow, Sandbox, or Deployment Checks first. Wren already shows that last step can happen fast. On Klear, a one-line issue went live in under two minutes, and nobody had to touch it.

Wren gets there by closing the three biggest gaps that every software factory deals with but solves in inconsistent ways or NOT at all: the control plane, the context engine, and the fine-grained "auto-deployment" settings. Building those three aligns with Vercel's mission of providing a delightful DX, and they would sit naturally beside the services Vercel already offers. Let's look at how Wren's pieces line up with those services:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_vercel.png?v=7eb83d09d5e7" alt="Fourteen Vercel services that Wren uses: Functions for the app and its API, the AI Gateway for the models in early versions of Wren, the AI SDK for tools and typed answers, Workflow for steps that resume, Sandbox for one machine VM per change, Blob for jobs and the index, Runtime Cache for the current index, Global Config for switches and limits, Schedules that run every minute, Deployments for preview and live, Protection so only I get in, Vercel CI for the tests, build, and smoke test, Deployment Checks that hold bad deploys, and eve for the chat agent. Below them, two pieces Wren builds itself: the control plane (what runs next, what may ship, approvals, and the changelist) and the context engine (the code and design rules, pre-read for agents: an index, eight tools, and edit maps)." width="650" height="612">

Look at the bottom row. The control plane and the context engine are the two pieces Wren had to build itself, and they are also the first things a new builder would touch.

If I were setting Vercel's priorities, they would go in this order:

1. P0 is friction-free onboarding. Someone connects GitHub or Linear, sees every issue, runs the triage agents on the open ones, and starts from smart defaults for the ship gates.
2. P1 is a context engine as a service. It indexes every push, briefs every agent before its first model call, and connects sources beyond the code, like pull requests, error reports, analytics, and the design system.
3. P2 is ship rules and approvals as project settings. A change ships only after Vercel CI passes on that exact commit, and Vercel CI gains browser checks so a UI bug can be proven.
4. P3 is a bill per job and checks beyond the web. Each change shows the tokens every agent spent on it, and native builds like Klear's macOS, Windows, and iOS apps get validated too.

## How Would We Take This to Market?

Our go-to-market starts with friction-free onboarding, which means getting someone from the issue tracker they already use to a working software factory as fast as possible. Their first run would go like this:

1. They connect their existing GitHub or Linear issue tracker to Vercel. That one step brings all of their issues into Vercel, and they see every one of them in a single view.
2. With one click, they run our triage and classifier agents on the open issues. The agents read each issue, sort it by kind, risk, and size, and come back with a first analysis of the project's current state, like how many issues are small docs fixes and how many need a person.
3. AI suggests smart defaults for the auto-deployment gates, based on that analysis. A project full of one-line fixes might start with small changes shipping on their own, while a project with a lot of risky work starts with every change waiting for review. They can adjust any gate before anything ships.
4. From then on, the issues that don't need a person get fixed and shipped automatically, and everything else waits for them with the evidence they need to decide.

Here is what that first run could look like, starting from one big button:

<img src="images/wren-onboarding.png" alt="A big dark button with a plug icon on a white circle says Set up my software factory, with Connect GitHub or Linear to start underneath. Arrows lead down through four cards. First, all of your issues in one view: 42 open issues from GitHub or Linear, pulled into Vercel. Second, a first analysis of every open issue: 18 small fixes, 11 that need more detail, 9 features, and 4 risky changes. Third, smart defaults for the ship gates: small, low-risk fixes ship by themselves, and risky ones wait. Last, in blue with a sleeping face, sleep soundly: the fixes that don't need you ship overnight." width="650" height="646">

Each step is there to build confidence in the system. When someone watches our agents handle their own issues the way they would have, and sees the gates they picked hold back the risky changes, they start to trust it. That trust is what lets them sleep soundly at night while the issues that don't require them get solved.

## Friction Log

Here are the spots where building Wren on Vercel made me happy (🟢), blocked me (🔴), or slowed me down (⚠️):

- 🟢 Vercel's docs are really easy for an agent to use. Every page can be read as Markdown, and my coding agent could search all of them from the terminal with `npx vercel docs`. eve goes a step further and ships its docs inside its package, so my agent read them right there and built Wren's chat pretty quickly.
- 🟢 [Sandbox](https://vercel.com/docs/vercel-sandbox) was a pleasant surprise. Each job gets its own VM with root access, so installing PHP and Chromium for our browser tests took only about a minute.
- 🟢 I could redeploy Wren in the middle of a job without breaking it. [Workflow](https://vercel.com/docs/workflow) picks the job back up at the step it was on instead of starting over. When a job is waiting for me to approve or reject it, the job stays paused until I get to it, and nothing has to keep running in the meantime.
- 🟢 To try out [Deployment Checks](https://vercel.com/docs/deployment-checks), I pushed a commit I knew would fail. The check caught it, and klear.kirupa.com kept serving the last good version.
- 🟢 I dropped the [Copilot SDK](https://github.com/microsoft/copilot-sdk)'s native runtime into a Vercel Function, and it loaded on the very first try.
- 🔴 Wren can only build and test Klear's web app. Klear's repo also holds its macOS, Windows, and iOS apps, and checking those builds needs machines and simulators that I couldn't get on Vercel. It would be excellent if Vercel could validate non-web builds like these too.
- 🔴 I wanted to run my GitHub Copilot subscription through Vercel's [AI Gateway](https://vercel.com/docs/ai-gateway), but that isn't possible today. The gateway works with API keys (either its own or ones I bring from a model provider), and a Copilot subscription doesn't come with one. So Wren runs the [Copilot SDK](https://github.com/microsoft/copilot-sdk) inside its own functions instead, and it [signs in with my GitHub token](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/copilot.ts#L25-L47).
- ⚠️ Vercel doesn't have a control plane, a context engine, or rules for when a change may ship on its own. I ended up building all three into Wren, and [What Does Wren Do?](#what-does-wren-do) covers each of them.
- ⚠️ The Reproducer's browser screenshots are stored in Wren's private [Blob](https://vercel.com/docs/vercel-blob) store. A private image won't load for anyone reading a GitHub issue, so for now, the screenshots only [show up in Wren's Live view](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L368-L381).
- ⚠️ Before I switched Wren over to the Copilot SDK, its agents ran their models through the AI Gateway. The gateway showed a $5 balance, so I expected the paid models to work. Halfway through a job, though, a paid model failed with "Free tier users do not have access to this model." I fell back to free models, and their rate limits are the reason our agents still have [step budgets](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/agent-steps.ts#L187), lookup limits, and a [wrap-up turn](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/copilot.ts#L169-L176).
- ⚠️ Doing every build in the cloud adds up. Each fix gets its own Sandbox, and that Sandbox stays running while the agents think, Klear's tests and build run, and, for bugs, a browser takes screenshots. Sandbox memory was Wren's biggest Vercel line item ($4.92 of its $12.14 since December 12), more than all of its functions put together. The same build and tests on my own computer wouldn't add anything to a bill. Before Wren becomes a fully automated factory, I want it to tell people what each change will cost (in tokens, Sandbox time, and CI minutes) before it starts, and to let them set a limit, so that a big change waits for them instead of quietly running up a bill.
- ⚠️ Vercel CI expects a monorepo, and Klear is a single package. To get CI's tasks running, I added a [Turborepo workspace](https://github.com/kirupa/klear/blob/4c31de117e63f520ae2483399bf6817e0e6ba3eb/turbo.json) and moved the project's root directory.
- ⚠️ Inside Vercel CI, our smoke test kept failing with certificate errors. It started passing once I [pointed Node at CI's certificate file](https://github.com/kirupa/klear/blob/4c31de117e63f520ae2483399bf6817e0e6ba3eb/Web/package.json#L8) through `NODE_EXTRA_CA_CERTS`.
- ⚠️ Vercel CI posts a "Vercel CI" status right next to the deploy's "Vercel" status, and the two names are really easy to mix up. Wren mistook one for the other at first, so I had to [teach it the difference](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/github.ts#L151-L157).
- ⚠️ The Sandbox SDK reads its OIDC credentials from the request that is currently running. The Copilot SDK calls Wren's tools from native code, outside of that request, so at first, every single tool call failed. I fixed it by [running each tool inside a saved copy of the request's context](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/copilot.ts#L87-L100).
- ⚠️ I couldn't get eve to bundle Wren's Workflow code, so our chat's tools [call Wren's API](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/agent/lib/wren.ts) over HTTP instead. While Wren was behind Vercel Authentication, those calls into my own app also needed [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation).
- ⚠️ When my coding agent ran [`vercel env rm`](https://vercel.com/docs/cli/env), the CLI refused to delete the variable until I approved it myself, even with `--yes`. It slowed me down a bit, but I think it's the right default.

### What the Agents Taught Me

Some moments changed what I let the agents do on their own, what context they get, and how their work gets checked:

- The Implementer once edited the Reproducer's test so that its own fix would pass. I expected it to fix the code and leave the test alone, so now Wren [compares that test byte for byte](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L264-L270), and a fix that touches the test can't ship on its own.
- The Reproducer kept reading source code when it should have been looking at the page. To help it out, I gave it a [`look_at_page` tool](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L349-L359) that opens Klear in a real browser at any window size.
- The chat kept researching when it should have handed the work off. Its search tools now [go away after four lookups](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/agent/lib/wren.ts#L48), so it either answers the question or starts the job.
- My first context engine actually made the agents more expensive. The Implementer read the briefing and then searched as if it hadn't read it. So I turned the briefing into an edit map with exact line numbers, and I [took six unused tools away from the Implementer](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/agent-steps.ts#L138-L141).
- Wren believes what an issue says, even when the issue is wrong. My first draft of [issue #30](https://github.com/kirupa/klear/issues/30) named an example file that doesn't exist, and the Scout, the Implementer, and the Reviewer all trusted it, so the mistake was live in under two minutes. Wren fixed it from [issue #31](https://github.com/kirupa/klear/issues/31) in 1 minute 42 seconds. Next on my list is checking that every file a docs change mentions really exists.
- The [evals I wrote](https://github.com/kirupa/wren/tree/24d6303b3fffcddb4d497bd90ac6c110925fbb35/evals) at the end found two problems I had missed. Both reviewers [rated a one-line `vercel.json` change as low risk](https://github.com/kirupa/wren/blob/24d6303b3fffcddb4d497bd90ac6c110925fbb35/evals/live/cases.ts#L177-L185), and the chat [would have started a second fix for an issue that already had one waiting](https://github.com/kirupa/wren/blob/24d6303b3fffcddb4d497bd90ac6c110925fbb35/evals/live/cases.ts#L486-L492). The prompts now cover both cases, and 62 live eval cases run the real agents so those mistakes don't come back.
- I still need to think through what the agent integration for Wren can look like. If someone's primary interface is a coding agent like Claude, Codex, or Copilot, I'm not sure they should have to open Wren at all. The details Wren tracks, like what each agent did, what it cost, and which changes are waiting on a decision, could show up right inside that agent instead, through MCP or another approach. Wren's own chat already works a bit like this, since its tools call Wren's API.

## Why Shouldn't Vercel Build This?

There are good reasons to hold off, too:

- GitHub already shows a lot of what Wren's control plane shows. Pull requests carry their checks, reviews, and deployments, and GitHub's own coding agent can pick up an issue and report its progress right on it. As more of the work moves to agents, GitHub can add the rest of that visibility where teams already look.
- Linear is in a similar spot for planning. Every issue already has a status and an owner, and agents can be assigned issues like any teammate. A team that lives in Linear may want to see an agent's progress there rather than in another app.
- The coding agents themselves might take this on. Someone whose primary interface is Claude, Codex, or Copilot can already have that agent run tasks on a schedule, work in the background, reach other services through MCP, and follow skills and instructions kept in the repo. A scheduled task that checks for new issues every hour and fixes the small ones covers a lot of what Wren does, and it runs right where that person already works. If the agents keep adding abilities like these, a separate factory may be one more app that person doesn't want to open.
- The customization might not need its own screen at all. Most of what Wren's Settings tab changes could be one call to an AI agent. Someone could say "let UI changes wait for me, and allow up to 120 lines," and the agent would set the right parameters. That person never has to learn what a protected path or a Deployment Check is. They only need to know the rules they want.

Even so, I still believe there is huge developer value in Vercel building this. GitHub and Linear see the issues, but Vercel is the one that builds, previews, tests, and deploys the code. That puts Vercel in the best spot to connect an issue to the exact deploy that fixed it, and to decide when a change is safe to go live without a person. Developers would get all of that from the platform they already deploy on, with nothing new to wire together.
