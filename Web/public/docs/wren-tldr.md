# Wren

*15 December 2026*

## The Shortcomings with AI Software Factories Today

When we line up a few AI agents so that one sorts a new issue, another writes the change, and another reviews it before it ships, we have what is known as an AI **software factory**. The building blocks for one already exist, on Vercel and elsewhere, and that part is in pretty good shape.

What doesn't have an elegant solution yet is everything around those agents. Work arrives from GitHub, Linear, a chat, or an error alert, and there is no one place to see what each agent did, what it cost, or to step in when something goes sideways. Our agents also only see the code, while the reasons behind it live in old pull requests, design systems, specs, and error reports, so they search a lot and still hand back changes that are only partly done. On top of that, nobody has written down a clear rule for which changes are safe to ship without a person, so teams either review everything by hand or let changes through and hope the tests catch the rest.

Wren is how I tackled all three of these problems.

## Meet Wren

[Wren](https://wren-three-plum.vercel.app/) is a small software factory I built on Vercel. Here it is, watching Klear's GitHub issues:

<img src="https://www.kirupa.com/temp/images/wren_live_watching.png?v=36fcd1cc94e8" alt="Wren's Live tab in a browser window at wren-three-plum.vercel.app, for kirupa/klear, with Auto-ship on. A pulsing blue dot sits above the heading Watching kirupa/klear for new issues, which says to open an issue on GitHub and it appears within a few seconds, then the agents take their turns from triage to a fix running in production, and each step shows what it did. Below a button, Open a new issue on GitHub, the policy line reads: triage on, auto-fix on for clear, low-risk issues, auto-ship on, up to 80 lines in 4 files at low risk, and Vercel CI gates production. Recent issues lists eight: #32, an alternate Paper background, shipped; #31, README names a browser scenario that doesn't exist, shipped; #30, say how to run one browser scenario, shipped; #22, Format menu runs off the bottom of a short window, needs you; and #20, #18, #16, and #13, all shipped." width="650" height="553">

Wren is a control plane that gives someone (right now, just me) visibility into what my software factory is doing. One can see the current status of tasks, follow-up on items that require human input, customize settings, and chat with the "factory" directly from within Wren itself.

What you are seeing is a live version of Wren that works on the codebase for [Klear](https://klear.kirupa.com/), the Markdown editor I write in. It is also the editor you are reading this document in right now.

## What Problems Does It Solve?

Wren solves three problems:

**Centralized Control Plane**

The first problem is that there is no control plane. Agent work arrives from a bunch of places, like GitHub issues, Linear tickets, a chat, or an error alert. There is no one place to set the rules, see which agent did what and what it cost, or step in when something goes wrong:

<img src="images/wren-live-issue32.png" alt="Wren's Live view for kirupa/klear issue #32, Provide an alternate background called Paper that is a more muted form of the Light theme, opened by kirupa 7h 36m ago and picked up 8s after it was opened. A green banner says Fixed and live in 5h 10m. Below it: 5h 10m since the issue was opened, 5 agents have taken a turn, and 632.5k tokens in 34 model calls. A row of avatars joined by a line shows every stage, including GitHub, the context engine, the Triager, Scout, Reviewer, Implementer, and a You stage for my decision, then the deploy and the reindex. The first stage cards read Issue opened, Context engine briefs the agents (1s), Triager classifies it as a feature, low priority, clear (8s), Scout plans the change (7s), and Reviewer weighs the risk (6s), all Done." width="650" height="717">

A global control plane is the first thing Wren provides. It works on jobs rather than on GitHub issues, so it does not matter where a request came from. Today, jobs come from GitHub issues and from Wren's chat, and Linear or another tracker would plug in as one more source. Each job runs as a Vercel Workflow, each step is recorded with the model it used and its tokens, and the Live view shows a job from issue to production, with my decisions right there in it.

**Handling Missing Context**

The second problem is missing context. Our agents only see the code, so they search a lot, burn through tokens, and hand back changes that are only partly done. Wren's context engine is an agent-optimized version of everything a change depends on, like source and history from GitHub, the design system, specs, emails, and tickets.

The engine is re-indexed whenever a commit lands. Before an agent's first model call, it gets an edit map (the exact files and lines it needs to change). Today the engine holds Klear's source and its design rules, and other sources plug into the same index.

**Specifying Rules for a Safe Change**

The third problem is that there's no clear rule for a safe change. In Wren, every part of that rule is a setting.

<img src="images/wren-ship-rules.png" alt="Wren's Ship rules card for kirupa/klear, marked defaults: a change ships to production on its own only when it meets every rule below, and anything else becomes a pull request that waits for you. Let small changes ship on their own is checked. Most changed lines, 80. Most files, 4. Reviewer's risk rating, low risk only. Changes that affect the UI, can ship on their own. Checked: the Reviewer has to approve it, the repo's tests and build have to pass, Vercel CI has to pass on a branch before main moves, and a bug fix needs a test that failed before it and passes after it, unchanged. What counts as UI lists Web/public/css/, Web/public/app/ui/, Web/public/index.php, *.css, *.svg, and *.html. Paths that always need me lists vercel.json, Web/vercel.json, turbo.json, Web/turbo.json, package.json, Web/package.json, package-lock.json, and more. Under Starting a fix on its own, start a fix after triage when the issue is clear, small, and the Reviewer recommends it is checked." width="650" height="652">

I pick the most lines and files, the highest risk the Reviewer may give, whether UI changes may ship or always wait for me, and which paths always need me. I also pick whether the Reviewer's approval, the tests, Vercel CI, and a bug's reproduction are required.

Klear's defaults are strict: low risk only, at most 80 lines in 4 files, no protected files, and all of the requirements turned on. This means that a bug fix also needs a test that failed before the fix and passes once the fix is in, unchanged.

## Who Is It For?

Wren is for a solo builder or a small team with a live product and a steady trickle of small issues, like copy fixes, docs, small bugs, and small UI changes. Big features, design taste, and anything a test can't check still go to a person.

## What Does the Data Say?

The context engine cut the Implementer's tokens by **42%**. Across ten changes to Klear, each run four times with the engine and four times without it, the tokens went from 1.33 million to about 778,000, and the work took 12% less time. Here are the tokens the Implementer used on each change, averaged over the four runs:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_context.png?v=2e5f5082cbec" alt="Ten changes to Klear, from a button rename to a focus mode, each run four times with the context engine off and four times with it on. Each row shows the mean tokens the Implementer used on its first pass, engine off in gray and engine on in blue, with the change on the right: Rename a button (copy), 12,716 off and 12,213 on; README shortcut table (docs), 44,228 off and 39,159 on; Accent welcome title (visual), 37,147 off and 16,087 on; Toolbar focus rings (visual, accessibility), 99,459 off and 63,652 on; Word Count dialog (feature), 135,051 off and 125,854 on; Accent block quotes (visual), 48,756 off and 19,389 on; Menu open animation (motion), 23,172 off and 24,376 on; Clear Formatting (logic, with a test), 235,154 off and 108,231 on; Compact toolbar (visual feature), 303,000 off and 184,884 on; Focus mode (feature, with a test), 392,264 off and 184,104 on. All ten together: 1,330,947 tokens off and 777,949 on, -42%. Each row's two bars share one scale." width="650" height="773">

> **Note: Why did the menu animation cost more?**
> The menu animation used 5% more tokens with the context engine (24,376 against 23,172). It is a small job of about five model calls, and plain `git grep` finds the menu's animation code right away. With the engine on, the Implementer starts from a briefing that also quotes the design system's motion rules, and that briefing is sent again with every model call. The engine saved it less than one call on average (4.2 against 5), and it read a few more lines (76 against 52), so the extra text cost more than the call it saved.

The engine roughly breaks even on the smallest changes. It also made the work cheaper without making first attempts better, since the Reviewer approved 13 of 40 runs without it and 11 of 40 with it. A few more results look as follows:

- [Issue #30](https://github.com/kirupa/klear/issues/30) was picked up 8 seconds after I filed it, and it was live 1 minute 54 seconds later, using 45,500 tokens over 11 model calls.
- Wren refused to ship [a fix](https://github.com/kirupa/klear/pull/28) that passed Vercel CI, because it was 824 lines and it edited the test that proves it.
- On [issue #20](https://github.com/kirupa/klear/issues/20), the Reproducer's test failed on the bug, and the Reviewer caught a first fix that missed a case.

## What Are Its Limits?

There are a few things Wren can't do yet:

- Wren only builds and tests the web app. Validating non-web builds like Windows, macOS, iOS, and Android would be excellent, and that needs machines and simulators Wren does not have.
- Pull request history, specs, emails, errors, and analytics aren't in the context engine yet.
- The gates are only as good as the tests. A wrong detail in an issue ships just as fast as a right one.

## Why Should Vercel Build This?

Vercel already has most of what a factory like Wren needs. Let's look at how Wren's pieces line up with Vercel's services:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_vercel.png?v=7eb83d09d5e7" alt="Fourteen Vercel services that Wren uses: Functions for the app and its API, the AI Gateway for the models in early versions of Wren, the AI SDK for tools and typed answers, Workflow for steps that resume, Sandbox for one machine VM per change, Blob for jobs and the index, Runtime Cache for the current index, Global Config for switches and limits, Schedules that run every minute, Deployments for preview and live, Protection so only I get in, Vercel CI for the tests, build, and smoke test, Deployment Checks that hold bad deploys, and eve for the chat agent. Below them, two pieces Wren builds itself: the control plane (what runs next, what may ship, approvals, and the changelist) and the context engine (the code and design rules, pre-read for agents: an index, eight tools, and edit maps)." width="650" height="612">

The primitives for running a software factory exist as well as the [Foreman template](https://vercel.com/kb/guide/eve-software-factory) from eve for giving a structure for the agents that will run at each "station" of activity.

The challenge is that this requires a certain degree of sophistication from the developer in setting it up. Adoption of Vercel's software factory will revolve around how good the UX and onboarding will be. With Wren, we address the three biggest gaps that all software factories deal with but solve in inconsistent ways or NOT solve at all. That is why building the control plane, context engine, and the more fine-grained "auto-deployment" settings aligns with Vercel's mission around providing a delightful DX.

## Friction Log

Here are the pieces I had to build or work around, starting with the three we spent the most time on:

- **Control plane.** Vercel has the parts, like [Workflow](https://vercel.com/docs/workflow), [Global Config](https://vercel.com/docs/global-config), and [eve](https://vercel.com/docs/frameworks/agents/eve), but no one place that runs every agent job, shows each step with its model and tokens, and lets me step in. Wren builds that itself ([workflows](https://github.com/kirupa/wren/tree/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows)).
- **Context engine.** Vercel has no managed index of a project's code, so Wren [builds a SQLite file for each commit](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/engine/build.ts#L59-L143) and keeps it in [Blob](https://vercel.com/docs/vercel-blob). Pull requests, errors, and analytics would need connectors that only Vercel is in a position to offer.
- **Rules for when a deployment should ship on its own.** [Deployment Checks](https://vercel.com/docs/deployment-checks) hold a bad deploy, but nothing says which changes may go live without a person. Wren keeps those as [ship rules](https://github.com/kirupa/wren/blob/27d737f10efec69ae4c5554e51ad24654f4666aa/lib/ship-rules.ts#L51-L73) on its [Settings tab](https://github.com/kirupa/wren/blob/27d737f10efec69ae4c5554e51ad24654f4666aa/components/ShipRules.tsx).
- **Shipping after CI.** [Vercel CI](https://vercel.com/docs/ci) runs on a branch, and Wren has to [move main to the exact commit that passed](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L541-L544) by itself.
- **Webhooks.** GitHub can't call an app behind Vercel Authentication, so Wren's live page [checks for new issues itself](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/app/api/live/route.ts#L26-L31), and a [Schedule](https://vercel.com/docs/schedules) covers the rest of the time.
- **A monorepo for Vercel CI.** Klear is a single package, and Vercel CI's tasks needed a [Turborepo workspace](https://github.com/kirupa/klear/blob/4c31de117e63f520ae2483399bf6817e0e6ba3eb/turbo.json) and a new root directory.
- **Private screenshots.** Wren's [Blob](https://vercel.com/docs/vercel-blob) store is private, so the Reproducer's browser screenshots [live on Wren's job cards](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L368-L381) instead of in the GitHub comment.

The full explainer has a [longer friction log](https://klear.kirupa.com/?read=wren#what-was-the-friction-a-short-log).
