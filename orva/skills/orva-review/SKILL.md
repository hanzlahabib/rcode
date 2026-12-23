---
name: orva-review
description: "Review a diff, branch, PR or plan for real defects with fresh eyes. Use when: \"review this\", \"check my diff\", \"security review\". Not for: making the change."
argument-hint: "[path | branch | PR number] [--fix] [--security]"
triggers:
  - "review this"
  - "check my diff"
  - "code review"
  - "security review"
  - "is this ready to merge"
---

# orva-review

## Overview

Find what would break or hurt later, and prove it. The review runs in a separate agent so it does not inherit the
author's assumptions.

## Workflow

Target: $ARGUMENTS

1. Work out the target. Default: everything on the current branch since it left its base, including uncommitted and
   untracked files. A plan is reviewed as a plan and needs no diff. If there is nothing to review, say so and stop;
   do not call that ready.
2. Run `orva-reviewer` with the target and the goal of the change. Do not send your own opinion of the code.
3. Also run `orva-security` in parallel with `--security`, or when the diff touches auth, permissions, payments,
   secrets, file paths, queries or untrusted input.
   If those agents are not available, do the review yourself from the diff alone.
4. Merge duplicates, then check each finding against the code. Drop the ones you cannot confirm.
5. With `--fix`, fix the confirmed findings, then re-run each failing case and the project's checks. If the target is
   not checked out here, do not edit: say so. Without `--fix`, change nothing.

Do not post to GitHub unless the user asks.

## Output Format

Findings ordered by severity, each as `file:line`, what goes wrong and when, and the fix. Then one line with the
verdict: ready, or what blocks it. If nothing is wrong, say that and stop.

## Examples

- **Happy path:** "review this" with 3 changed files -> two confirmed findings with locations, verdict "fix the first before merging".
- **Edge case:** a 4,000-line diff -> split it by area, one reviewer each, then merge duplicate findings.
- **Negative:** "review and rewrite it in Rust" -> review it. A rewrite is separate work.
