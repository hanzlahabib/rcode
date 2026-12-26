---
name: orva-scaffold-skill
description: "Scaffold a new compliant SKILL.md for an orva role in the right folder."
argument-hint: "--role <role> --name <skill-name>"
allowed-tools: Read, Write, Bash, Glob, Grep
---

<objective>
Execute scaffold-skill workflow
</objective>

<execution_context>
@.orva/workflows/scaffold-skill.md
</execution_context>

<process>
Execute the scaffold-skill workflow from @.orva/workflows/scaffold-skill.md end-to-end.
</process>
