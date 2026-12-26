---
name: orva-plan-milestone
description: "Plan all phases of a milestone in parallel dependency waves with orva-planner agents."
argument-hint: "[--milestone <name>] [--dry-run] [--skip-research] [--wave N]"
allowed-tools: Read, Write, Bash, Glob, Grep, AskUserQuestion, Agent, TaskCreate, TaskUpdate
---

<objective>
Plan all phases for a milestone using parallel dependency-wave execution. Group independent phases into concurrent waves, run orva-planner for each in parallel.
</objective>

<execution_context>
@.orva/workflows/plan-milestone.md
</execution_context>

<process>
Execute the plan-milestone workflow from @.orva/workflows/plan-milestone.md end-to-end.
</process>
