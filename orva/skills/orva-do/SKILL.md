---
name: orva-do
description: "Take any task from request to verified result with only as much process as it needs. Use when: \"orva kar do\", \"let orva handle this\", \"build/fix/change X\". Not for: plain questions."
argument-hint: "<task>"
triggers:
  - "orva kar do"
  - "let orva handle this"
  - "do this with orva"
  - "build this"
  - "fix this end to end"
---

# orva-do

## Overview

One entry point for work. Judge the size of the task, use the lightest path that fits, and finish it. Do the
work; do not hand the user a list of commands to choose from.

## Workflow

Task: $ARGUMENTS

If the task is empty, continue the open plan in `.planning/plans/` if there is exactly one. Otherwise ask what to do.

1. **Look first.** Read the files the task touches and the project's own instructions. Do not plan from guesses.
2. **Pick a path.**

   | The task is | Do this |
   |---|---|
   | Small: the change is clear and touches a few files | Make the change now, in this session. |
   | A bug with an unknown cause | Reproduce it, find the cause, then fix the cause. Do not patch the symptom. |
   | Several steps or files, but the approach is clear | List the steps briefly, then do them in this session. |
   | Large, risky, or longer than one session | Follow the `orva-plan` skill, then `orva-execute`. |
   | Research with no code change | Follow the `orva-research` skill. |
   | A review of existing code or a diff | Follow the `orva-review` skill. |
   | Independent areas for several terminal agents | Follow the `orva-herdr-orchestration` skill. |

3. **Ask only when it matters.** Ask one question if two readings of the task lead to different work and the code
   does not settle it. Otherwise state the assumption and continue.
4. **Verify.** Run the checks that prove the change works: the tests, the type check, or the program itself.
5. **Audit your diff,** including new files: `git diff` leaves out untracked ones, `git status` lists them. Remove
   anything the task did not need. For a change to auth, payments, data deletion or user input, also give the
   `orva-security` agent the goal and the changed files, and fix what it proves. If that agent is not available, do
   that check yourself.

Commit only if the user or the project's instructions ask for commits. Never push, publish or deploy unless the
user asked for that in this task.

## Output Format

A few lines: what changed, how it was verified, and anything unfinished or assumed. If a check failed or was not
run, say so.

## Examples

- **Happy path:** "add a retry to the upload call" -> read the call and its tests, make the change, run the tests, report.
- **Edge case:** "make checkout better" -> read checkout, then ask which problem to solve, because the goal decides the work.
- **Negative:** "what does this function do?" -> just answer. No plan, no agents.
