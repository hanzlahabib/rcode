---
name: orva-execute
description: "Execute a plan file task by task, checking each one. Use when: \"execute the plan\", \"continue the plan\". Not for: work with no plan (use orva-do)."
argument-hint: "[plan file]"
triggers:
  - "execute the plan"
  - "continue the plan"
  - "run the plan"
  - "resume where we left off"
  - "do the next task"
---

# orva-execute

## Overview

Work through a plan until its goal is met. The checkboxes in the plan file are the only progress record, so any
session can stop and another can continue.

## Workflow

Plan: $ARGUMENTS

1. Open the plan. With no argument, use the open one in `.planning/plans/`; if there are several, ask which. An older
   plan or `SPRINT.md` file works too. If it has no checkboxes, add one for each of its tasks first and tick only
   those whose check passes now.
2. Compare it with the code and `git status`. If the code has moved on, correct the plan first.
3. Do the unchecked tasks in order:
   - By default, do them in this session.
   - Give a task to an `orva-executor` agent when several unblocked tasks share no files, or when it is large enough
     to crowd out this session. Send the plan path, the task number and the files it owns. Start parallel agents in
     one message, at most four at a time. If that agent is not available, do every task here.
   - Run each task's `check` yourself before ticking its box. An agent saying it is done is not proof.
4. If a task turns out to be wrong, fix the plan and continue. Stop and ask only if the goal or a recorded decision
   has to change.
5. When every box is ticked, run the `Done when` check and give the `orva-reviewer` agent the plan path, its goal and every
   change made for it, including new untracked files and commits from this and earlier sessions. If that agent is
   not available, review those changes yourself. Fix what is proven, then set `Status: done`.

Commit per task if the project's instructions or the user ask for commits, staging only that task's files. You
commit, after the check passes; tell agents not to. Never push unless asked.

## Output Format

Tasks done, the result of the final check, findings fixed or left open, and what remains. Short lines, no banners.

## Examples

- **Happy path:** 5 tasks, 2 independent -> two executors run in parallel, the rest run here, each check passes, the review is clean.
- **Edge case:** a check fails twice for the same reason -> stop repeating it, find the cause, and update the plan if the approach was wrong.
- **Negative:** no plan exists and the request is one small fix -> make the fix. Do not create a plan for it.
