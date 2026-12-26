---
name: orva-progress
description: "Alias of /orva-status --verbose: full state dashboard with decisions, blockers and next steps."
argument-hint: ""
allowed-tools: Bash, Read, Grep
---

<objective>
Alias of `/orva-status --verbose`. Produces the verbose project state dashboard — phase, sprint progress, recent decisions, blockers, last council session, and a Next Up route tree.
</objective>

<execution_context>
@.orva/workflows/progress.md
</execution_context>

<process>
Execute the progress workflow from @.orva/workflows/progress.md end-to-end. That workflow delegates to `.orva/workflows/status.md` in verbose mode — single source of truth via `orva-tools progress init`.
</process>
