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

- **Compact mode.** Choose **Settings → General → Work details → Compact**. A whale made of dots appears beside the current thought or tool activity and elapsed time. Scroll through progress updates and tool calls together. When the final answer starts, it leaves the collapsible area and streams at full length. A follow-up message stays visible and starts a new section once the model receives it.
- **Follow output** keeps the conversation and the active process group near the latest text as lines wrap, tools run, or rows fold. Scroll up to pause and return to the bottom to resume.
- **Automatic folding** opens reasoning rows, process groups and `run_code` program rows while they run and folds them when they finish. Errors and interruptions leave a program row open. You can still open or close them yourself. Chat UX respects DSH’s “on next message” collapse setting.
- **Program-count progressive application**: when switching sessions, DSH renders the conversation first; `run_code` program-row counters catch up in idle time slices, starting with the newest content.
- **`run_code`** opens while running and folds on success. Errors and interruptions leave it open. The blue counter shows how many tools the program called. Its digits roll as the count changes.

### Other chat features

- **File changes** show diffs for `write`, `edit`, and `apply_patch`, including calls made inside `run_code`. A multi-file patch lists paths and combined line counts on one row. Click a path to open the file or expand the row to review the changes by file.
- **Caret motion**: the input caret slides, 80 ms, whether you type, arrow around, or click. It covers the main composer, the answer box of a question card, and the inline editor for queued messages (the one you use for follow-ups to a running subagent).
- **Send bubble morph** (on by default): once sent, a slab the size and colour of the composer lifts off its top edge carrying the text you just typed, narrowing as it goes and re-wrapping to the shrinking width, then turning into the colour of the bubble it lands on — 350 ms in all. The composer itself stays put the whole time; the slab rises off it rather than the input being wiped and redrawn. A switch on the Plugins page turns it off.
- **Each new ChatUX version switches to Compact once**: the first launch after an update sets **Work details** to **Compact** and records that version. If you switch back under Settings → **General** in the same version, the plugin leaves your choice alone until the next update.
- **Cache-hit rate**: the pill under the composer keeps one decimal, and its colour walks a six-stop ramp from 90% to 99% — red below 90, deep green at 99 and above; the "Cache hit" label keeps the capsule's default text colour, and the colour scale applies only to the digits and percent sign that follow (the token total and separator in Detailed mode are unaffected too). When the reading changes, the digits that changed pop to their new values — each one drops back in from just below while the old digit fades out the other way (500 ms, lower digits starting later); a switch on the Plugins page turns it off.
- **Context occupancy**: choose between the original gradient and a pie; the original gradient is the default. It keeps dsh's ring and colours the whole occupied arc in one colour that changes with token usage. The pie turns the ring into a solid 16px pie, cuts the occupied slice along a fold line and pushes it out with a constant 1.2px gap. Both use a six-stop scale driven by token usage: 250K green, 283.3K light green, 316.7K yellow, 350K orange-yellow, 400K red-orange, 450K red — green below 250K and red at 450K and above, with green to orange-yellow over 250K–350K and orange-yellow to red over 350K–450K. The reading takes the same colour, and the percentage beside it pops too. Switch under "Context meter style" on the Plugins page.
- **Composer scrollbars are hidden**: the main composer's scroll container and the composer textarea stop showing them. The wheel and the keyboard still scroll, and content past fourteen lines still scrolls. Always on, no switch.
- **Trajectory tab without the composer**: on the Trajectory tab dsh floats the composer over the ledger; the plugin takes the whole composer seat out so the ledger runs to the bottom, and it comes back the moment you switch back to Chat.

## Install

To install this release from GitHub, open **Plugins** → **Add plugin** in dsh and enter:

```
github:Alm-Allen/dsh-chat-ux#v0.9.3
```

Or install it in the `web` profile from the command line:

```sh
dsh plugin --profile web add github:Alm-Allen/dsh-chat-ux#v0.9.3
```

The repository includes the build output. Omitting `#v0.9.3` resolves `main` at install time, not on every push. To upgrade, choose a newer tag from [GitHub Releases](https://github.com/Alm-Allen/dsh-chat-ux/releases). The package name alone (`@alm-allen/dsh-chat-ux`) installs the npm version; npm releases and GitHub tags are published separately and may differ.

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
| Context meter style | Original gradient | Choose Original gradient or Pie. |
| Live change counts | on | Show `+n -m` as arguments stream into direct `write`, `edit`, and `apply_patch` calls. Turn this off to hide the live estimates. File paths, input size, and final counts stay visible. |

"Work details" is not on the plugin card: it lives in dsh's own Settings → **General**. The first launch after a ChatUX update switches to **Compact** once; a manual choice stays untouched for the rest of that version.

## Compatibility

- Chat UX `0.9.3` targets DSH `0.4.1-alpha.2`. In the expanded composer, Enter inserts a line break and Ctrl+Enter or Cmd+Enter sends. In the collapsed composer, Enter also sends. The animation follows these shortcuts and the main Send button without changing how DSH handles input.
- With plugin `0.4.7` on dsh Desktop `0.3.0-rc.4`, a user confirmed that the panel scrolls with the pointer over a report summary. This was not a full compatibility check.
- An earlier item-by-item check was against dsh `0.3.0-rc.2` (0.4.2): the host attributes, tokens, seats, platform-module exports and client-loading contracts the plugin relies on were unchanged. The session panel and team toggle were introduced on dsh `0.3.0-rc.1`; task trees and reports use the experimental Timeline plugin. Reports cover the whole session and remain available across tree changes. Chat UX reads saved reports without enabling timed reports or making extra model calls. The toggle appears only in eligible root sessions.
- `package.json` declares no `engines.dsh`; its client platform is `web`. Treat the check result for the corresponding dsh version as the compatibility statement.
- Node `^24.22.3 || >=26.13.1`.

## About this repository

This repository carries the plugin's source, product and development docs, and release notes, with a committed `dist/`. The build wrapper `scripts/wrap-client.cjs` is tracked in the repository, while the dependency lock file is not; a fresh clone needs `pnpm install` before `npm run build` (which clears the committed `dist/` first — to use the plugin, install it from the Plugins page, npm, or the GitHub repository).

Every release is recorded in [CHANGELOG.md](./CHANGELOG.md) — the tag-triggered workflow takes the release notes out of it.

## License

[MIT](./LICENSE)
