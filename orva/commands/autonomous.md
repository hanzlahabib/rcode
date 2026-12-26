---
name: orva-autonomous
description: "Run plan, execute and verify cycles for all remaining phases, pausing at checkpoints and failures."
argument-hint: "[--from N] [--to M] [--only N] [--interactive]"
allowed-tools: Read, Bash, Agent, AskUserQuestion
---

<objective>
Execute remaining incomplete phases autonomously — plan, execute, verify in a loop, pausing only at checkpoints, failures, or decision gates.
</objective>

<execution_context>
@.orva/workflows/autonomous.md
</execution_context>

<process>
Execute the autonomous workflow from @.orva/workflows/autonomous.md end-to-end.
Loop through todo phases: spawn orva-planner if no SPRINT.md, then orva-executor, handle checkpoints.
</process>
