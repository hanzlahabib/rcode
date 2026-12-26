---
name: orva-check-implementation-readiness
description: "Verify a feature is ready to implement (PRD, architecture, dependencies) before writing code."
argument-hint: "[--phase <n>]"
allowed-tools: Read, Write, Bash, Glob, Grep, Agent
---

<objective>
Execute check-implementation-readiness workflow
</objective>

<execution_context>
@.orva/workflows/check-implementation-readiness.md
</execution_context>

<process>
Execute the check-implementation-readiness workflow from @.orva/workflows/check-implementation-readiness.md end-to-end.
</process>
