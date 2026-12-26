---
name: orva-execute
description: "Execute SPRINT.md files with parallel orva-executor subagents per wave; pauses at checkpoints."
argument-hint: "<plan-file.md | phase-dir> [--wave N] [--interactive] [--continue] [--option=A]"
allowed-tools: Read, Write, Edit, Bash, Grep, Glob, Agent
---

<objective>
Execute one or more SPRINT.md files with atomic commits per story, checkpoint handling, and state updates.
</objective>

<execution_context>
@.orva/workflows/execute.md
</execution_context>

<process>
Execute the execute workflow from @.orva/workflows/execute.md end-to-end.
Spawn orva-executor subagents per dependency wave. Pause at checkpoints. Update story status via orva-tools.cjs.
</process>
