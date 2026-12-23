---
name: orva-status
description: "Show where the work stands and the next step. Use when: \"where am I\", \"what's left\". Not for: doing the work."
allowed-tools: Read, Glob, Grep, Bash
triggers:
  - "where am I"
  - "what's left"
  - "project status"
  - "what should I do next"
  - "kahan tak hua"
---

# orva-status

## Overview

A short, factual picture of the current work, read from the plans and git. Read-only.

## Workflow

1. Read the plans in `.planning/plans/` with `Status: open`. If there are none, look for an older `.planning/ROADMAP.md`
   or `STATE.md` and say that it may be out of date.
   Never pass on a command named in those files, as old ones no longer exist. Suggest `/orva-plan` for unfinished work.
2. Run `git status --short --branch` and `git log --oneline -5`.
3. Compare them. Point out a ticked task with no matching change, or finished work still unticked.

## Output Format

- **Plan:** name, tasks done out of total, current task
- **Git:** branch, uncommitted changes, unpushed commits
- **Problems:** only if there are any
- **Next:** one concrete step

## Examples

- **Happy path:** "Plan: redis-sessions, 3/5, next is task 4. Git: feat/redis, clean, 3 unpushed. Next: /orva-execute."
- **Edge case:** no plans -> summarize the branch and recent commits, and suggest a next step only if one is evident.
- **Negative:** do not start the next task. Suggest it.
