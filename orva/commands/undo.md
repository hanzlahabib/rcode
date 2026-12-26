---
name: orva-undo
description: "Safe git revert — roll back phase or plan commits with dependency checks."
argument-hint: "--last N | --phase NN [--to-snapshot] | --plan NN-MM"
allowed-tools:
  - Read
  - Grep
  - Glob
  - Bash
  - Task
  - AskUserQuestion
---

@.orva/workflows/undo.md
