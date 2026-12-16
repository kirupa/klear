# Wren in Two Pages

*15 December 2026*

Wren is a small software factory I built on Vercel. Here it is, watching Klear's GitHub issues:

<img src="https://www.kirupa.com/temp/images/wren_live_watching.png?v=36fcd1cc94e8" alt="Wren's Live tab in a browser window at wren-three-plum.vercel.app, for kirupa/klear, with Auto-ship on. A pulsing blue dot sits above the heading Watching kirupa/klear for new issues, which says to open an issue on GitHub and it appears within a few seconds, then the agents take their turns from triage to a fix running in production, and each step shows what it did. Below a button, Open a new issue on GitHub, the policy line reads: triage on, auto-fix on for clear, low-risk issues, auto-ship on, up to 80 lines in 4 files at low risk, and Vercel CI gates production. Recent issues lists eight: #32, an alternate Paper background, shipped; #31, README names a browser scenario that doesn't exist, shipped; #30, say how to run one browser scenario, shipped; #22, Format menu runs off the bottom of a short window, needs you; and #20, #18, #16, and #13, all shipped." width="650" height="553">

When someone files a GitHub issue, Wren's agents triage it, make the change, test it, and review it. A small, proven change ships to production without me, and everything else comes to me with the evidence I need to decide. Wren looks after [Klear](https://klear.kirupa.com), the Markdown editor I write in and the one you're reading this document in right now. The [full explainer](https://klear.kirupa.com/?read=wren) has the details.

## Why I Built It

A coding agent can write a fix in minutes, but getting that fix into production safely still takes a person. Somebody has to check that the agent understood the problem, see what it did, and decide whether it's safe to ship. I wanted agents that handle the easy changes from end to end and bring me only the hard calls.

## What Problems Does It Solve?

1. **No control plane.** Agent work arrives from many places, like GitHub issues, Linear tickets, a chat, or an error alert, and there's no one place to set the rules, see which agent did what and what it cost, or step in. That global control plane is the first thing Wren provides. It works on jobs instead of GitHub issues, so it doesn't matter where the work came from. Today jobs come from GitHub issues and Wren's chat, and Linear or another tracker plugs in as one more source. Each job runs as a Vercel Workflow, every step is recorded with its model and tokens, and the Live view shows a job from issue to production, with my decisions right there in it.
2. **Missing context.** Agents only see the code, so they search a lot, burn tokens, and hand back partial changes. Wren's **context engine** is an agent-optimized version of everything a change depends on: source and history from GitHub, the design system, specs, emails, tickets, and more. It's indexed on every commit and handed to each agent as an edit map (the exact files and lines to change) before its first model call. Today it holds Klear's source and design rules, and other sources plug into the same index.
3. **No rule for a safe change.** Every part of Wren's threshold for shipping on its own is a setting: the most lines and files, the highest risk the Reviewer may give, whether UI changes may ship or always wait for me, which paths always need me, and whether the Reviewer, the tests, Vercel CI, and a bug's reproduction are required. Klear's defaults are strict: low risk, at most 80 lines in 4 files, no protected files, and every requirement on, so a bug fix also needs a test that failed before the fix and passes after it, unchanged.

## Who Is It For?

A solo builder or small team with a live product and a steady trickle of small issues, like copy fixes, docs, small bugs, and small UI changes. Big features, design taste, and anything a test can't check still go to a person.

## What Does the Data Say?

**42% fewer tokens.** Across ten changes to Klear, run four times with the context engine and four without, the engine cut the Implementer's tokens from 1.33 million to about 778,000, and the work took 12% less time. Here are the tokens the Implementer used on each change, averaged over the four runs:

<img src="https://www.kirupa.com/ai_fundamentals/images/wren_overview_context.png?v=2e5f5082cbec" alt="Ten changes to Klear, from a button rename to a focus mode, each run four times with the context engine off and four times with it on. Each row shows the mean tokens the Implementer used on its first pass, engine off in gray and engine on in blue, with the change on the right: Rename a button (copy), 12,716 off and 12,213 on; README shortcut table (docs), 44,228 off and 39,159 on; Accent welcome title (visual), 37,147 off and 16,087 on; Toolbar focus rings (visual, accessibility), 99,459 off and 63,652 on; Word Count dialog (feature), 135,051 off and 125,854 on; Accent block quotes (visual), 48,756 off and 19,389 on; Menu open animation (motion), 23,172 off and 24,376 on; Clear Formatting (logic, with a test), 235,154 off and 108,231 on; Compact toolbar (visual feature), 303,000 off and 184,884 on; Focus mode (feature, with a test), 392,264 off and 184,104 on. All ten together: 1,330,947 tokens off and 777,949 on, -42%. Each row's two bars share one scale." width="650" height="773">

The other results look as follows:

- **Live in under two minutes.** [Issue #30](https://github.com/kirupa/klear/issues/30) was picked up 8 seconds after I filed it and was live 1 minute 54 seconds later, using 45,500 tokens over 11 model calls.
- **Unsafe changes stop.** Wren refused [a fix](https://github.com/kirupa/klear/pull/28) that passed Vercel CI, because it was 824 lines and edited the test that proves it.
- **Bugs get proven.** On [issue #20](https://github.com/kirupa/klear/issues/20), the Reproducer's test failed on the bug, and the Reviewer caught a first fix that missed a case.

The engine roughly breaks even on the smallest changes, and it made the work cheaper without making first attempts better (the Reviewer approved 13 of 40 runs without it and 11 of 40 with it).

## What Are Its Limits?

- Wren only builds and tests the web app. Validating non-web builds like Windows, macOS, iOS, and Android would be excellent, and it needs machines and simulators Wren doesn't have.
- Pull request history, specs, emails, errors, and analytics aren't in the context engine yet.
- The gates are only as good as the tests. A wrong detail in an issue ships as fast as a right one.

## Why Should Vercel Build This?

Vercel already covers most of the line: Functions, Workflow, Sandbox, Blob, Global Config, Vercel CI, Deployment Checks, and eve. Wren's own 8,200 lines of TypeScript are nearly all the two missing pieces, a control plane and a context engine (about 1,300 lines). Vercel builds every commit already, so it's best placed to keep a context engine fresh with connectors beyond the code, and to offer ship rules, approvals, and a bill per job as project settings.
