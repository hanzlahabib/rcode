---
name: orva-discuss
description: "Quick sync with one orva agent. Lighter than /orva-council — one agent, no cross-talk, optional save."
argument-hint: "[agent-name] <question>"
allowed-tools:
  - Read
  - Bash
  - Agent
  - AskUserQuestion
---

<objective>
Quick sync with one orva agent — lighter than council. One agent answers, no cross-talk, optional artifact save.
</objective>

<execution_context>
@.orva/workflows/discuss.md
</execution_context>

<process>
Execute the discuss workflow from @.orva/workflows/discuss.md end-to-end.
Identify the right agent from the question, spawn it, return focused answer.
</process>
