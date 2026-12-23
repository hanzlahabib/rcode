---
name: orva-herdr-orchestration
description: "Run parallel cld agents in herdr panes and merge their work. Use when: \"run agents in herdr\", \"orchestrate agents\", \"fan out\", \"fix campaign\". Not for: work one agent can do."
triggers:
  - "run agents in herdr"
  - "orchestrate agents"
  - "spin up agents"
  - "fan out this work"
  - "parallel audit"
  - "autonomous fix campaign"
  - "herdr mein chalao"
---

# orva-herdr-orchestration

## Overview

Run several Claude agents side by side in `herdr`, a terminal multiplexer for agents, then merge their work safely.
You coordinate, check and merge; the agents do the work. It pays off only for independent areas.

There are two modes. **Fan-out** is one bounded batch and is described here. **Campaign** is many waves over hours:
read [campaign.md](campaign.md) as well.

## Rules

1. Launch agents with `cld`, the alias for `claude --dangerously-skip-permissions`, typed into the pane with
   `send-text` and `send-keys Enter`. Do not use `herdr pane run` for it, and `claude -p` is invisible to herdr. Use the
   model the user's instructions name for delegated work.
2. These agents run any command without asking. Isolation is the only protection: give each its own git worktree, never
   the main checkout. If the user's instructions group several agents in one worktree, give each a separate list of
   files it owns.
3. Commit locally only. Agents never push, merge, deploy, or run a `gh` command that writes, such as creating a PR or
   comment. Do those yourself, and only after the user approves.
4. Start each agent's first message with `/orva-do <task>`.
5. Text left at an idle prompt is not a question from the agent. Do not submit it.
6. Ask before deleting any branch, even a merged one.
7. Do not promise to check back unless something will really wake you, such as `/loop` or a schedule. Otherwise tell
   the user to ask for a status.

## Commands

```bash
herdr workspace list
herdr tab list --workspace <wid>
herdr tab create --workspace <wid> --label "X" --cwd PATH --focus
herdr tab close <tab_id>               # IDs may change after a close: list again
herdr pane list --workspace <wid>      # pane_id, label, agent_status
herdr pane split <pane_id> --direction right|down --cwd PATH --no-focus
herdr pane rename <pane_id> "Label"
herdr pane read <pane_id> --source visible|recent --lines N --format text
herdr pane send-text <pane_id> "text"  # types the text, no newline
herdr pane send-keys <pane_id> Enter|C-c|Backspace
```

`agent_status` is `working`, `blocked` (waiting for an answer), `idle`, `done` or `unknown`. It is read from the
screen text, so a hung agent can show `working` forever.

## Workflow

1. Split the work into areas that share no files. Use 3 to 5 agents, four to a tab. More than about 10 at once can run
   the machine out of memory.
2. Create a worktree and branch for each area: `git worktree add ../<repo>-worktrees/<area> -b <area> <base>`.
3. Create the tab, split the panes, and send `cld` to each. Wait about 7 seconds for it to start.
4. Send each agent a message that stands on its own:

   ```
   /orva-do <task>
   Worktree: <path>. Branch: <branch>. Stay inside both.
   You own: <files or area>. Other agents are working on: <areas>.
   Done when: <check>. Stop there.
   Commit each change separately. Do not push, merge, or run gh commands that write.
   Keep scratch notes out of the commits. Finish with a list of commits and what you verified.
   ```

5. Check the panes every few minutes. Read a `blocked` pane and answer it. If one shows `working` for 25 minutes with
   no new commit or output, press `C-c` and give the item to a new agent.
6. Before merging a branch, confirm the work yourself: read `git diff <base>...<branch>`, and run its tests and lint.
   The agent's summary is not proof.
7. Merge the smallest branch first with `git merge --no-ff --no-edit <area>` and re-run the project checks after each
   merge. If one makes them worse, undo it with `git revert -m 1 --no-edit HEAD`; without `--no-ff` a fast-forward would
   leave all but the last commit in place. In a conflict, read both sides and keep the complete result; never use
   `-X ours` or `-X theirs`. If you are not sure, run `git merge --abort` and ask.
8. Remove the merged worktrees and close the tab.

## Output Format

While running: one line per pane with its area, status and last commit. At the end: branches merged, checks run with
their results, anything not merged and why.

## Examples

- **Happy path:** "audit auth, API, DB and frontend in parallel" -> 4 worktrees, 4 panes, 4 reports, branches checked and merged.
- **Edge case:** two areas both need the same service file -> run them one after the other, or give the file to one agent.
- **Negative:** "fix the typo in the README" -> edit it directly. No herdr.
