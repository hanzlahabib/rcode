---
name: orva-plan
description: "Write an executable plan file for work too large to do in one go. Use when: \"plan this\", \"break this down\". Not for: small changes."
argument-hint: "<what to build>"
triggers:
  - "plan this"
  - "break this down"
  - "write a plan for"
  - "plan the migration"
  - "how should we build this"
---

# orva-plan

## Overview

Turn a goal into one plan file that another session could execute without asking questions. Every claim about the
code comes from reading it.

## Workflow

Goal: $ARGUMENTS

1. Read the relevant code. If that means reading many files, give the `orva-planner` agent the goal and the Output
   Format below, and use the plan it writes. Otherwise, or if that agent is not available, plan here.
2. Settle open decisions. Ask the user only about choices that change the result, all in one message, each with
   your recommendation. Include the planner's open questions, and record the answers under Decisions.
3. Write `.planning/plans/<slug>.md` in the format below, or update the file the planner wrote.
4. Check it: does finishing every task really reach the goal? Does each named file and function exist, or is it
   marked new? Remove tasks the goal does not need.
5. Show the user the goal, the task list and the risks. Start executing only if they asked for the work itself.

Tasks can run in parallel only if they share no files. Say so with `after:`.

## Output Format

```markdown
# <Goal in one line>

Status: open
Done when: <observable result, and the command that proves it>

## Decisions
- <choice>: <reason>

## Tasks
- [ ] 1. <outcome>
  - files: path/a.ts, path/b.ts (new)
  - do: <what to change, specific enough to execute>
  - check: <command or observation>
- [ ] 2. <outcome>
  - after: 1
  - files: ...

## Risks
- <what could go wrong and how it would show>
```

## Examples

- **Happy path:** "plan moving sessions to Redis" -> read the session code, write 4 tasks with files and checks, and show them.
- **Edge case:** the goal needs a product decision, such as what happens to logged-in users -> ask before writing the tasks.
- **Negative:** "rename this variable" -> no plan. Make the change.
