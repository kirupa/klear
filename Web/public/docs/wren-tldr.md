# Wren

*15 December 2026*

## The Shortcomings with AI Software Factories Today

When we line up a few AI agents so that one sorts a new issue, another writes the change, and another reviews it before it ships, we have what is known as an AI **software factory**. The building blocks for one already exist, on Vercel and elsewhere, and that part is in pretty good shape.

What doesn't have an elegant solution yet is everything around those agents:

- Work arrives from GitHub, Linear, a chat, or an error alert, and there is no one place to see what each agent did, what it cost, or to step in when something goes sideways.
- Our agents only see the code. The reasons behind it live in old pull requests, design systems, specs, and error reports, so the agents search a lot and still hand back changes that are only partly done.
- Nobody has written down a clear rule for which changes are safe to ship without a person, so teams either review everything by hand or let changes through and hope the tests catch the rest.

Wren is how I tackled all three of these problems.

## Meet Wren

[Wren](https://wren-three-plum.vercel.app/) is a small software factory I built on Vercel. Here it is, watching Klear's GitHub issues:

<img src="https://www.kirupa.com/temp/images/wren_live_watching.png?v=36fcd1cc94e8" alt="Wren's Live tab in a browser window at wren-three-plum.vercel.app, for kirupa/klear, with Auto-ship on. A pulsing blue dot sits above the heading Watching kirupa/klear for new issues, which says to open an issue on GitHub and it appears within a few seconds, then the agents take their turns from triage to a fix running in production, and each step shows what it did. Below a button, Open a new issue on GitHub, the policy line reads: triage on, auto-fix on for clear, low-risk issues, auto-ship on, up to 80 lines in 4 files at low risk, and Vercel CI gates production. Recent issues lists eight: #32, an alternate Paper background, shipped; #31, README names a browser scenario that doesn't exist, shipped; #30, say how to run one browser scenario, shipped; #22, Format menu runs off the bottom of a short window, needs you; and #20, #18, #16, and #13, all shipped." width="650" height="553">

Wren is a control plane that gives someone (right now, just me) visibility into what my software factory is doing. One can see the current status of tasks, follow-up on items that require human input, customize settings, and chat with the "factory" directly from within Wren itself.

What you are seeing is a live version of Wren that works on the codebase for [Klear](https://klear.kirupa.com/), the Markdown editor I write in. It is also the editor you are reading this document in right now.

## What Does Wren Do?

Wren takes on each of those three gaps:

**Centralized Control Plane**

Wren gives all of the factory's work one home. It works on jobs rather than on GitHub issues, so a request can come from a GitHub issue or Wren's chat today, and from Linear or another tracker later. Each job runs as a Vercel Workflow, and the Live view follows it from the issue all the way to production, showing which agent took each turn, the model it used, and the tokens it spent. Here is the record for [issue #13](https://github.com/kirupa/klear/issues/13), which asked for one line in a README, condensed:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_timeline.png?v=2d54eeb3e936" alt="A timeline for Klear issue #13. 12:11:43, the issue is filed, asking to add the Node version to the README. 12:12:32, Wren notices it, 49s later, on its schedule. 12:13:14, the Triager, Scout, and Reviewer have all taken a turn and commented. 12:13:15, the fix starts by itself: a minor, low-risk docs change. 12:26:38, the Reviewer asks for a fix: a missing blank line before a table. 12:28:43, the Reviewer approves, and all 508 tests pass. 12:28:45, the fix is pushed to main, and Fixes #13 closes the issue. 12:29:02, it's live on klear.kirupa.com after Vercel's production deploy. 12:30:05, the context engine is reindexed, so agents now see the change." width="650" height="529">

When a job needs me, my decision sits right there in the Live view too, and whatever I pick is posted back to the GitHub issue.

**Handling Missing Context**

Wren's context engine is an agent-optimized version of everything a change depends on, like source and history from GitHub, the design system, specs, emails, and tickets.

Wren [builds a SQLite file for each commit](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/engine/build.ts#L59-L143) and [stores it](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/engine/store.ts#L24-L38) in [Vercel Blob](https://vercel.com/docs/vercel-blob). Let's look at what is inside:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_engine.png?v=ec130f7d45be" alt="Top to bottom. Klear's main branch is rebuilt into a new index whenever a commit lands. The index is one SQLite file per commit, kept in Blob, with six tables (files, fts, symbols, refs, chunks, and meta) and 60-line chunks for ranked search: 421 source files, 1,946 chunks, and 17MB, built in about 2 seconds. Beside the source files sits added context, the ROFL Design System condensed into six sections: color and themes, accessibility, motion, type and spacing, component states, and UI copy. On top of the index sit eight read-only tools (search_code, ranked_search, find_symbol, outline, read_file, list_dir, follow_references, and who_references) and an edit map, the briefing, with files, exact lines, tests, and design rules. The six agents start from the edit map and ask the tools for anything it misses." width="650" height="846">

The engine is re-indexed whenever a commit lands. Before an agent's first model call, it gets an edit map (the exact files and lines it needs to change), so it can go straight to the work. Today the engine holds Klear's source and its design rules, and other sources plug into the same index.

**Specifying Rules for a Safe Change**

In Wren, every part of the rule for a safe change is a setting:

<img src="images/wren-ship-rules.png" alt="Wren's Ship rules card for kirupa/klear, marked defaults: a change ships to production on its own only when it meets every rule below, and anything else becomes a pull request that waits for you. Let small changes ship on their own is checked. Most changed lines, 80. Most files, 4. Reviewer's risk rating, low risk only. Changes that affect the UI, can ship on their own. Checked: the Reviewer has to approve it, the repo's tests and build have to pass, Vercel CI has to pass on a branch before main moves, and a bug fix needs a test that failed before it and passes after it, unchanged. What counts as UI lists Web/public/css/, Web/public/app/ui/, Web/public/index.php, *.css, *.svg, and *.html. Paths that always need me lists vercel.json, Web/vercel.json, turbo.json, Web/turbo.json, package.json, Web/package.json, package-lock.json, and more. Under Starting a fix on its own, start a fix after triage when the issue is clear, small, and the Reviewer recommends it is checked." width="650" height="652">

I pick the most lines and files, the highest risk the Reviewer may give, whether UI changes may ship or always wait for me, and which paths always need me. I also pick whether the Reviewer's approval, the tests, Vercel CI, and a bug's reproduction are required. A change that meets every rule ships to production by itself, and anything else becomes a pull request that waits for me.

Klear's defaults are strict: low risk only, at most 80 lines in 4 files, no protected files, and all of the requirements turned on. This means that a bug fix also needs a test that failed before the fix and passes once the fix is in, unchanged.

## What Does the Data Say?

The context engine cut the Implementer's tokens by **42%**. Across ten changes to Klear, each run four times with the engine and four times without it, the tokens went from 1.33 million to about 778,000, and the work took 12% less time. Here are the tokens the Implementer used on each change, averaged over the four runs:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_context.png?v=2e5f5082cbec" alt="Ten changes to Klear, from a button rename to a focus mode, each run four times with the context engine off and four times with it on. Each row shows the mean tokens the Implementer used on its first pass, engine off in gray and engine on in blue, with the change on the right: Rename a button (copy), 12,716 off and 12,213 on; README shortcut table (docs), 44,228 off and 39,159 on; Accent welcome title (visual), 37,147 off and 16,087 on; Toolbar focus rings (visual, accessibility), 99,459 off and 63,652 on; Word Count dialog (feature), 135,051 off and 125,854 on; Accent block quotes (visual), 48,756 off and 19,389 on; Menu open animation (motion), 23,172 off and 24,376 on; Clear Formatting (logic, with a test), 235,154 off and 108,231 on; Compact toolbar (visual feature), 303,000 off and 184,884 on; Focus mode (feature, with a test), 392,264 off and 184,104 on. All ten together: 1,330,947 tokens off and 777,949 on, -42%. Each row's two bars share one scale." width="650" height="773">

> **Note: Why did the menu animation cost more?**
> The menu animation used 5% more tokens with the context engine (24,376 against 23,172). It is a small job of about five model calls, and plain `git grep` finds the menu's animation code right away. With the engine on, the Implementer starts from a briefing that also quotes the design system's motion rules, and that briefing is sent again with every model call. The engine saved it less than one call on average (4.2 against 5), and it read a few more lines (76 against 52), so the extra text cost more than the call it saved.

The engine roughly breaks even on the smallest changes. It also made the work cheaper without making first attempts better, since the Reviewer approved 13 of 40 runs without it and 11 of 40 with it. A few more results look as follows:

- [Issue #30](https://github.com/kirupa/klear/issues/30) was picked up 8 seconds after I filed it, and it was live 1 minute 54 seconds later, using 45,500 tokens over 11 model calls.
- Wren refused to ship [a fix](https://github.com/kirupa/klear/pull/28) that passed Vercel CI, because it was 824 lines and it edited the test that proves it.
- On [issue #20](https://github.com/kirupa/klear/issues/20), the Reproducer's test failed on the bug, and the Reviewer caught a first fix that missed a case.

## Why Should Vercel Build This?

Vercel already has most of what a factory like Wren needs. Let's look at how Wren's pieces line up with Vercel's services:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_vercel.png?v=7eb83d09d5e7" alt="Fourteen Vercel services that Wren uses: Functions for the app and its API, the AI Gateway for the models in early versions of Wren, the AI SDK for tools and typed answers, Workflow for steps that resume, Sandbox for one machine VM per change, Blob for jobs and the index, Runtime Cache for the current index, Global Config for switches and limits, Schedules that run every minute, Deployments for preview and live, Protection so only I get in, Vercel CI for the tests, build, and smoke test, Deployment Checks that hold bad deploys, and eve for the chat agent. Below them, two pieces Wren builds itself: the control plane (what runs next, what may ship, approvals, and the changelist) and the context engine (the code and design rules, pre-read for agents: an index, eight tools, and edit maps)." width="650" height="612">

The primitives for running a software factory exist as well as the [Foreman template](https://vercel.com/kb/guide/eve-software-factory) from eve for giving a structure for the agents that will run at each "station" of activity.

The challenge is that this requires a certain degree of sophistication from the developer in setting it up. Adoption of Vercel's software factory will revolve around how good the UX and onboarding will be. With Wren, we address the three biggest gaps that all software factories deal with but solve in inconsistent ways or NOT solve at all. That is why building the control plane, context engine, and the more fine-grained "auto-deployment" settings aligns with Vercel's mission around providing a delightful DX.

## Friction Log

Here are the moments that slowed me down, surprised me, or changed what our agents do:

- Wren only builds and tests the web app. Validating non-web builds like Windows, macOS, iOS, and Android would be excellent, and that needs machines and simulators Wren does not have.
- I couldn't use my GitHub Copilot subscription through Vercel's [AI Gateway](https://vercel.com/docs/ai-gateway), because the gateway reaches models with an API key and a Copilot subscription doesn't come with one. Wren instead hosts the [Copilot SDK](https://github.com/microsoft/copilot-sdk)'s runtime in its own functions and [signs in with my GitHub token](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/copilot.ts#L25-L47).
- Vercel CI expected a monorepo. Klear is a single package, and CI's tasks need a proper Turborepo workspace, so I added [one](https://github.com/kirupa/klear/blob/4c31de117e63f520ae2483399bf6817e0e6ba3eb/turbo.json) and moved our project's root directory.
- Inside Vercel CI, our smoke test failed with certificate errors. It started passing once it [handed CI's certificate file to Node](https://github.com/kirupa/klear/blob/4c31de117e63f520ae2483399bf6817e0e6ba3eb/Web/package.json#L8) through `NODE_EXTRA_CA_CERTS`.
- Vercel CI posts a "Vercel CI" status right next to the deploy's "Vercel" status, and Wren first mistook the wrong one for the deployment ([the fix](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/github.ts#L151-L157)).
- [Deployment Checks](https://vercel.com/docs/deployment-checks) worked really well, and production kept serving the last good version when I pushed a commit I knew would fail.
- In early Wren, the AI Gateway showed a $5 balance, but a paid model failed halfway through a job with "Free tier users do not have access to this model." Free models are why our agents have [step budgets](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/agent-steps.ts#L187), lookup limits, a [wrap-up turn](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/copilot.ts#L169-L176), and (back then, for the Reproducer) [a model I picked by testing the free ones side by side](https://github.com/kirupa/wren/blob/b7dada1d119c6fc9f576196de3a7332f389f2473/lib/settings.ts#L15-L18).
- Moving to GitHub Copilot was mostly smooth: the Copilot SDK's native runtime loaded in a Vercel Function on the first try. Its tool callbacks arrive from native code, though, without the request's context, so the Sandbox SDK couldn't find its OIDC credentials and every tool call failed. Running each handler in a [snapshot of the run's async context](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/copilot.ts#L87-L100) fixed it.
- Copilot has no embedding model, so the context engine's search by meaning became a [ranked search](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/lib/engine/query.ts#L80-L115) over the same index.
- Our agents cut corners, so more of the checking moved into code. The Implementer once edited the Reproducer's test so it would pass, so Wren now [compares that test byte for byte](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L264-L270). The Reproducer kept reading source code when it should have been looking at the page, so it got a [`look_at_page` tool](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L349-L359). The chat kept researching when it should have handed off, so its search tools now [go away after four lookups](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/agent/lib/wren.ts#L48).
- [Sandbox](https://vercel.com/docs/vercel-sandbox) was a pleasant surprise. Our VM comes with root access, so installing PHP and Chromium took about a minute, and running jobs kept running on the deployment they started on while I redeployed.
- eve's bundled docs work well for an agent, and my coding agent read them straight from the package and built our chat quickly. eve wouldn't bundle Wren's Workflow code, though, so our chat's tools [call Wren's API](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/agent/lib/wren.ts), and reaching my own protected app needed [Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation).
- The Vercel CLI asked for a person. [`vercel env rm`](https://vercel.com/docs/cli/env) refused to delete a variable without my approval, even with `--yes`. It slowed me down, but I think it's the right default. A checkpoint that a person owns belongs in the platform as well as in each app.
- Our [Blob](https://vercel.com/docs/vercel-blob) store is private, so browser screenshots can't appear in a public GitHub comment. They [live on Wren's job cards](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/workflows/steps.ts#L368-L381) for now.
- Our first context engine made our agents more expensive, not cheaper. The Implementer read the briefing and then searched as if it hadn't. That pushed the briefing from search results to an edit map with exact lines, and it took six tools away from the Implementer.
- My first benchmark measured the Reviewer more than the context engine. With the engine on, the Reviewer also saw the design rules, asked for more fixes, and the extra rounds swamped the token counts. The benchmark now gives both kinds of runs the same Reviewer and a single round.
- GitHub can't call Wren, because Vercel Authentication answers every request, so the [live page looks for new issues itself](https://github.com/kirupa/wren/blob/d435a6b4f26b30bf7a14f868f6378efba54c1df6/app/api/live/route.ts#L26-L31) while it's open, and the Schedule covers the rest of the time.
- A wrong detail in an issue ships as fast as a right one. My first draft of [issue #30](https://github.com/kirupa/klear/issues/30) gave an example file that doesn't exist yet, and the Scout, the Implementer, and the Reviewer all trusted it, so it was live in under two minutes. Wren fixed it from [issue #31](https://github.com/kirupa/klear/issues/31) in 1 minute 42 seconds. Checking in code that every path a docs change names really exists is next on my list.
