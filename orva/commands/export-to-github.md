---
name: orva-export-to-github
description: "Push phases, stories and decisions to GitHub via orva github-sync, with a decisions export mode."
argument-hint: "[target] [--execute] [--repo owner/name] [--with-labels] [--decisions [--since ISO]]"
allowed-tools:
  - Read
  - Bash
  - AskUserQuestion
---

@.orva/workflows/export-to-github.md
