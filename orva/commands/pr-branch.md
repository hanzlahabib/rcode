---
name: orva-pr-branch
description: "Create a clean PR branch without orva planning artifacts so reviewers see only code. Use before /orva-ship."
argument-hint: "[<base-branch>]"
allowed-tools: Read, Write, Bash, Glob, Grep, AskUserQuestion
---

<objective>
Execute pr-branch workflow
</objective>

<execution_context>
@.orva/workflows/pr-branch.md
</execution_context>

<process>
Execute the pr-branch workflow from @.orva/workflows/pr-branch.md end-to-end.
</process>
