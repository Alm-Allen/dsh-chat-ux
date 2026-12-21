# dsh-chat-ux

English | [中文](./README.md)

A chat-area UX plugin for the [DeepSeek Harness (dsh)](https://github.com/deepseek-ai/deepseek-harness) web GUI.

Chat UX follows new output, folds finished steps, and puts progress reports in the session panel.

## What it does

- **Task progress in the session panel.** Click the tree title to open the active plan. See weighted progress, blockers and the latest update. Running tasks use the sidebar spinner and completed tasks get a circled check. Expand finished items once the plan is complete or more than three top-level tasks are done. You can also remove an imported draft here. When there is no active tree, the panel shows regular todos.
- **Progress reports.** The session panel lists saved reports newest first and hides the section when there are none. With the pointer over a summary, the wheel scrolls the panel. A long list scrolls first, then the panel takes over at either end. Hover to read progress, open questions and suggested actions in a separately scrollable preview. Click a summary to open that report in Timeline.
- **Agent Teams.** Toggle collaboration directly in the model menu. Hover over the info icon for details. Once a model has been used in the session, dsh still asks before turning collaboration off.

**Task progress and todos stay in the session panel.** Closing the panel, collapsing a section or switching to a narrow window keeps the composer clear. The same applies if the panel is unavailable. Queued messages, approvals and progress cards in chat keep their usual positions.

### Streaming and tool calls

- **Follow output** keeps the conversation and the active process group near the latest text as lines wrap, tools run, or rows fold. Scroll up to pause and return to the bottom to resume.
- **Automatic folding** opens reasoning rows, process groups and `run_code` program rows while they run and folds them when they finish. Errors and interruptions leave a program row open. You can still open or close them yourself. Chat UX respects DSH’s “on next message” collapse setting.
- **`run_code`** opens while running and folds on success. Errors and interruptions leave it open. The blue counter shows how many tools the program called. Its digits roll as the count changes.

### Other chat features

- **File changes** show diffs for `write`, `edit`, and `apply_patch`, including calls made inside `run_code`. A multi-file patch lists paths and combined line counts on one row. Click a path to open the file or expand the row to review the changes by file.
- **Caret motion**: the input caret slides, 80 ms, whether you type, arrow around, or click. It covers the main composer, the answer box of a question card, and the inline editor for queued messages (the one you use for follow-ups to a running subagent).
- **Send bubble morph** (on by default): once sent, a slab the size and colour of the composer lifts off its top edge carrying the text you just typed, narrowing as it goes and re-wrapping to the shrinking width, then turning into the colour of the bubble it lands on — 350 ms in all. The composer itself stays put the whole time; the slab rises off it rather than the input being wiped and redrawn. A switch on the Plugins page turns it off.
- **Work details default to Standard**: on the web client, dsh's "Work details" setting is filled in as **Standard** (dsh's own web default is Detailed). Once you pick a mode yourself under Settings → **General**, your choice wins and the plugin leaves it alone.
- **Cache-hit rate**: the pill under the composer keeps one decimal, and its colour walks a six-stop ramp from 90% to 99% — red below 90, deep green at 99 and above; the label beside the reading takes the same colour (the token total and the separator dot in Detailed mode do not). When the reading changes, the digits that changed pop to their new values — each one drops back in from just below while the old digit fades out the other way (500 ms, lower digits starting later); a switch on the Plugins page turns it off.
- **Context occupancy as a pie**: the ring becomes a solid 16px pie. Its six-stop colour scale follows token usage rather than the percentage: standard models use 200K green, 240K light green, 280K yellow, 320K orange-yellow, 360K red-orange and 400K red (green below 200K, red from 400K); models whose name matches `gpt.*?astra` (the GPT Astra series) use 150K green, 162.5K light green, 175K yellow, 187.5K orange-yellow, 200K red-orange and 272K red (green below 150K, red from 272K). The reading takes the same colour. The occupied slice is cut from the disc and pushed out along the bisector, with a constant 1.2px gap; turn the whole pie off on the Plugins page and dsh's own ring comes back. The percentage beside it pops too.
- **Composer glass** (on by default): the input card itself gets a translucent base, a backdrop blur of 22px at 130% saturation, plus a top highlight, an inner rim and a bottom inner shadow. The send button (stop while it runs) and the add button on the left wear the same material. The stats row below and the cards above are untouched, and no fade band is drawn above the composer. A switch on the Plugins page turns it off.
- **Composer scrollbars are hidden**: the main composer's scroll container and the composer textarea stop showing them. The wheel and the keyboard still scroll, and content past fourteen lines still scrolls. Always on, no switch.
- **Window notifications**: two channels, both switchable. When DSH stops and waits on you — a question, a plan to approve, a tool call to allow — a Windows notification pops up carrying what it just wrote (one line, truncated at 140 characters) rather than a fixed line of copy. When a turn ends, another one pops up with the session name, how long it took and the opening of the reply, its title saying finished / hit an error / was interrupted; several turns ending together queue up three seconds apart, and if a question is still waiting on you the end-of-turn one is skipped. Three settings: off, unfocused, always; always is the default. Switchable on the Plugins page.
- **Trajectory tab without the composer**: on the Trajectory tab dsh floats the composer over the ledger; the plugin takes the whole composer seat out so the ledger runs to the bottom, and it comes back the moment you switch back to Chat.

## Install

To install this release from GitHub, open **Plugins** → **Add plugin** in dsh and enter:

```
github:Alm-Allen/dsh-chat-ux#v0.4.8
```

Or install it in the `web` profile from the command line:

```sh
dsh plugin --profile web add github:Alm-Allen/dsh-chat-ux#v0.4.8
```

The repository includes the build output. Omitting `#v0.4.8` resolves `main` at install time, not on every push. To upgrade, choose a newer tag from [GitHub Releases](https://github.com/Alm-Allen/dsh-chat-ux/releases). The package name alone (`@alm-allen/dsh-chat-ux`) installs the npm version; npm releases and GitHub tags are published separately and may differ.

If the change does not appear, restart dsh and reload the page. The switch on the Plugins page disables the plugin. To uninstall it from the `web` profile, run:

```sh
dsh plugin --profile web remove @alm-allen/dsh-chat-ux
```

## Configuration

Every switch lives on the plugin's own row on the **Plugins** page:

| Option | Default | Meaning |
| --- | --- | --- |
| Automatic folding | on | When off, reasoning rows, process groups, and `run_code` program rows stop opening and closing on their own; clicking still works. |
| Follow output | on | Turn off to use DSH’s own scrolling. |
| Caret motion | On typing | Off / On move / On typing. |
| Send bubble morph | on | When off, the message appears straight at its place, with no slab carrying its text. |
| Cache-hit reels | on | When off, a changed rate swaps instantly. |
| Context pie | on | When off, dsh's own ring comes back. |
| Composer glass | on | When off, the composer, the send button and the add button all go back to dsh's own look, and nothing behind it is blurred. |
| Live change counts | on | Show `+n -m` as arguments stream into direct `write`, `edit`, and `apply_patch` calls. Turn this off to hide the live estimates. File paths, input size, and final counts stay visible. |
| Window notifications | always | Three steps: off / unfocused / always. One control covers both channels — waiting on you, and a turn that just ended (error and interruption included). |

"Work details" is not on the plugin card: it lives in dsh's own Settings → **General**, and the plugin only fills in Standard while you have not chosen a mode yourself.

## Compatibility

- With plugin `0.4.7` on dsh Desktop `0.3.0-rc.4`, a user confirmed that the panel scrolls with the pointer over a report summary. This was not a full compatibility check.
- The latest item-by-item check was against dsh `0.3.0-rc.2` (0.4.2): the host attributes, tokens, seats, platform-module exports and client-loading contracts the plugin relies on were unchanged. The session panel and team toggle were introduced on dsh `0.3.0-rc.1`; task trees and reports use the experimental Timeline plugin. Reports cover the whole session and remain available across tree changes. Chat UX reads saved reports without enabling timed reports or making extra model calls. The toggle appears only in eligible root sessions.
- `package.json` declares no `engines.dsh`; its client platform is `web`. Treat the check result for the corresponding dsh version as the compatibility statement.
- Node `^24.22.3 || >=26.13.1`.

## About this repository

This repository carries the plugin's source, product and development docs, and release notes, with a committed `dist/`. The `scripts/` and dependency lock file needed for a local build are not part of the public repository, so a fresh clone cannot run `npm run build`; install the plugin from the Plugins page, npm, or the GitHub repository.

Every release is recorded in [CHANGELOG.md](./CHANGELOG.md) — the tag-triggered workflow takes the release notes out of it.

## License

[MIT](./LICENSE)
