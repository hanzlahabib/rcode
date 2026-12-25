---
name: orva-plan
description: "Turn council follow-ups or a task description into executable SPRINT.md files via orva-planner."
argument-hint: "<list | show <id> | <description>> [--phase <name>] [--output <dir>]"
allowed-tools: Read, Write, Glob, Grep, Bash, Agent
---

<objective>
Convert scope or task description into executable SPRINT.md files with story breakdown, dependencies, and acceptance criteria.
</objective>

<execution_context>
@.orva/workflows/plan.md
</execution_context>

<process>
Execute the plan workflow from @.orva/workflows/plan.md end-to-end.
Spawn orva-planner to produce SPRINT.md. Run orva-sprint-checker to verify quality before execution.
</process>
