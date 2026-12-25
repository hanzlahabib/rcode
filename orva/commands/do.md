---
name: orva-do
description: "[ROUTER] Picker: asks which orva command fits, never acts on its own. Use when: \"orva kar do\", \"let orva handle this\", \"raise a PR\", \"plan this phase\". Not for: plain coding."
argument-hint: "[optional question or task description]"
allowed-tools:
  - Read
  - Bash
  - AskUserQuestion
---

<objective>
Route freeform input to the best /orva-* command. A dispatcher: it never does the work itself.
</objective>

<execution_context>
@.orva/workflows/do.md
</execution_context>

<process>
Execute the do workflow from @.orva/workflows/do.md end-to-end.
Route user intent to the best orva command and invoke it.
</process>
