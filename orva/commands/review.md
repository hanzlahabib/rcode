---
name: orva-review
description: "Cross-AI peer review — invoke external AI CLIs to independently review phase plans."
argument-hint: ""
allowed-tools: Read, Write, Bash, Glob, Grep, AskUserQuestion, Agent
---

<objective>
Cross-AI peer review — invoke external AI CLIs to independently review phase plans.
</objective>

<execution_context>
@.orva/workflows/review.md
</execution_context>

<process>
Execute the review workflow from @.orva/workflows/review.md end-to-end.
</process>
