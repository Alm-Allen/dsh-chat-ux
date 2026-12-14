# dsh-chat-ux

English | [中文](./README.md)

A chat-area UX plugin for the [DeepSeek Harness (dsh)](https://github.com/deepseek-ai/deepseek-harness) web GUI.

Chat UX follows new output, folds finished steps, and puts progress reports in the session panel.

## What it does

- **Task progress in the session panel.** Click the tree title to open the active plan. See weighted progress, blockers and the latest update. Running tasks use the sidebar spinner and completed tasks get a circled check. Expand finished items once the plan is complete or more than three top-level tasks are done. You can also remove an imported draft here. When there is no active tree, the panel shows regular todos.
- **Progress reports.** Scroll through saved reports for this session, newest first. Hover over a summary to read progress, open questions and suggested actions in a scrollable preview. Click it to open that report in Timeline. The section stays hidden until a report exists.
- **Agent Teams.** Toggle collaboration directly in the model menu. Hover over the info icon for details. Once a model has been used in the session, dsh still asks before turning collaboration off.

**Task progress and todos stay in the session panel.** Closing the panel, collapsing a section or switching to a narrow window keeps the composer clear. The same applies if the panel is unavailable. Queued messages, approvals and progress cards in chat keep their usual positions.

### Streaming and tool calls

- **Follow output** keeps the conversation and the active process group near the latest text as lines wrap, tools run, or rows fold. Scroll up to pause and return to the bottom to resume.
- **Token fade-in** applies to new text in replies and expanded reasoning. Code, tables and tool output appear immediately. Fade-in pauses above 170 tok/s and resumes at or below that speed. DSH calculates the session average from finished steps. Fade-in stays available until the first reading arrives.
- **Automatic folding** opens reasoning and process groups while they run. You can still open or close them yourself. Chat UX respects DSH’s “on next message” collapse setting.
- **`run_code`** opens while running and folds on success. Errors and interruptions leave it open. The blue counter shows how many tools the program called. Its digits roll as the count changes.

### Other chat features

- **File changes** show diffs for `write`, `edit`, and `apply_patch`, including calls made inside `run_code`. A multi-file patch lists paths and combined line counts on one row. Click a path to open the file or expand the row to review the changes by file.
- **Caret motion**: the input caret slides, 80 ms, whether you type, arrow around, or click. It covers the main composer, the answer box of a question card, and the inline editor for queued messages (the one you use for follow-ups to a running subagent).
- **Send bubble morph** (on by default): once sent, a slab the size and colour of the composer lifts off its top edge carrying the text you just typed, narrowing as it goes and re-wrapping to the shrinking width, then turning into the colour of the bubble it lands on — 350 ms in all. The composer itself stays put the whole time; the slab rises off it rather than the input being wiped and redrawn. A switch on the Plugins page turns it off.
- **Work details default to Standard**: on the web client, dsh's "Work details" setting is filled in as **Standard** (dsh's own web default is Detailed). Once you pick a mode yourself under Settings → **General**, your choice wins and the plugin leaves it alone.
- **Cache-hit rate**: the pill under the composer keeps one decimal, and its colour walks a six-stop ramp from 90% to 99% — red below 90, deep green at 99 and above; the label beside the reading takes the same colour (the token total and the separator dot in Detailed mode do not). When the reading changes, the digits that changed pop to their new values — each one drops back in from just below while the old digit fades out the other way (500 ms, lower digits starting later); a switch on the Plugins page turns it off.
- **Context occupancy as a pie**: the ring becomes a solid 16px pie on a 20%–40% ramp (green below 20, red at 40 and above), with the reading in the same colour. The occupied slice is cut along a fold line pivoted at the centre and slides out along the bisector, and the gap between the two pieces is a constant 1.2px wide; turn the whole pie off on the Plugins page and dsh's own ring comes back. The percentage beside it pops too.
- **Composer glass** (on by default): the input card keeps its own blue gradient — the same two-ends-tinted, middle-clear shape DSH uses on its sidebar, with the end tints kept faint enough to be only just visible — lets just under a tenth of it through, and adds a light blur plus a top highlight, an inner rim and a bottom inner shadow. The send button (stop while it runs) and the add button on the left wear the same material — a blue slice of that glass for the send circle, a neutral one for the add circle. The stats row below and the cards above are untouched, and the fade band above it still fades to the canvas colour. A switch on the Plugins page turns it off.
- **Composer scrollbars are hidden**: the main composer's scroll container and the composer textarea stop showing them. The wheel and the keyboard still scroll, and content past fourteen lines still scrolls. Always on, no switch.
- **Window notifications**: two channels, both switchable. When DSH stops and waits on you — a question, a plan to approve, a tool call to allow — a Windows notification pops up carrying what it just wrote (one line, truncated at 140 characters) rather than a fixed line of copy. When a turn ends, another one pops up with the session name, how long it took and the opening of the reply, its title saying finished / hit an error / was interrupted; several turns ending together queue up three seconds apart, and if a question is still waiting on you the end-of-turn one is skipped. Three settings: off, unfocused, always; always is the default. Switchable on the Plugins page.
- **Trajectory tab without the composer**: on the Trajectory tab dsh floats the composer over the ledger; the plugin takes the whole composer seat out so the ledger runs to the bottom, and it comes back the moment you switch back to Chat.

## Install

In the dsh web GUI, open **Plugins** → **Add plugin** and enter the package name:

```
@alm-allen/dsh-chat-ux
```

Or from the command line (this forwards to pnpm inside the profile directory):

```sh
dsh plugin --profile web add @alm-allen/dsh-chat-ux
```

Restart dsh and reload the page. To remove it, use the plugin page or:

```sh
dsh plugin --profile web remove @alm-allen/dsh-chat-ux
```

### Install from the GitHub repository

You can also install straight from the repository — the build output is committed, so no build approval is required:

```sh
dsh plugin --profile web add github:Alm-Allen/dsh-chat-ux
```

Pin it to a commit so later pushes cannot change what you installed:

```sh
dsh plugin --profile web add github:Alm-Allen/dsh-chat-ux#<commit-sha>
```

## Configuration

Every switch lives on the plugin's own row on the **Plugins** page:

| Option | Default | Meaning |
| --- | --- | --- |
| Automatic folding | on | When off, reasoning rows, process groups, and `run_code` program rows stop opening and closing on their own; clicking still works. |
| Follow output | on | Turn off to use DSH’s own scrolling. |
| Token fade-in | on | Fade in new reply and reasoning text when the session average allows it. |
| Caret motion | On typing | Off / On move / On typing. |
| Send bubble morph | on | When off, the message appears straight at its place, with no slab carrying its text. |
| Cache-hit reels | on | When off, a changed rate swaps instantly. |
| Context pie | on | When off, dsh's own ring comes back. |
| Composer glass | on | When off, the composer, the send button and the add button all go back to dsh's own look, and nothing behind it is blurred. |
| Live change counts | on | Show `+n -m` as arguments stream into direct `write`, `edit`, and `apply_patch` calls. Turn this off to hide the live estimates. File paths, input size, and final counts stay visible. |
| Window notifications | always | Three steps: off / unfocused / always. One control covers both channels — waiting on you, and a turn that just ended (error and interruption included). |

"Work details" is not on the plugin card: it lives in dsh's own Settings → **General**, and the plugin only fills in Standard while you have not chosen a mode yourself.

## Compatibility

- The session panel and team toggle were checked against dsh `0.3.0-rc.1`. Task trees and reports use the experimental Timeline plugin. Reports cover the whole session and remain available across tree changes. Chat UX reads saved reports without enabling timed reports or making extra model calls. The toggle appears only in eligible root sessions.

- Targets the newest RC and the newest Alpha of both dsh lines (web and desktop). **The minimum supported release is `0.2.2-rc.1`** (from `0.3.2` on); `0.2.1` and older are no longer supported and get no fallbacks.
- Node `^22.19.0 || >=24.0.0`.

## About this repository

This repository carries the plugin's source and release notes. Build scripts and internal design docs are not part of it, so a fresh clone cannot run `npm run build`; install the package from npm instead.

Every release is recorded in [CHANGELOG.md](./CHANGELOG.md) — the tag-triggered workflow takes the release notes out of it.

## License

[MIT](./LICENSE)
