---
name: orva-lens-audit
triggers:
  - orva-lens-audit
  - lens audit
  - lens audit karo
  - run lens audit
  - audit with lens
  - audit lens
  - specific lens audit
  - run security lens
  - run performance lens
  - run testability lens
  - run all lenses
  - 16 lens audit
  - yagni lens
  - over-engineering audit
not-for:
  - phase audit (use /orva-audit phase)
  - milestone audit (use /orva-audit milestone)
  - karpathy audit without lens context (use /orva-review --karpathy)
description: "Run a structured 16-lens code audit (one lens or all) and print ready-to-paste GitHub issue bodies."
argument-hint: "[<1-16> | <lens-name> | all]"
allowed-tools: Read, Write, Bash, AskUserQuestion
---

## Overview

16-lens audit entry point. Each lens is an independent inspection angle:
security, performance, testability, extensibility, dep-health, error-recovery,
state-machine, i18n, documentation, cross-platform, karpathy, sxo,
observability, naming, coverage, yagni.

Runs the selected lens(es), prints labelled findings, outputs GH issue bodies
for each lens with findings. Never modifies files — audit-first, fix-second.

## Workflow

@.orva/workflows/lens-audit.md

## Output Format

Per-lens labelled finding blocks, then a summary banner with counts, then
foldable GitHub issue bodies ready to copy-paste or pipe to `gh issue create`.

## Examples

**Happy path — interactive:**
```
/orva-lens-audit
→ shows lens picker, user selects 1 (security)
→ runs security lens, prints findings, prints GH issue body
```

**Happy path — direct:**
```
/orva-lens-audit security
/orva-lens-audit 3
/orva-lens-audit all
```

**Edge — no findings:**
```
/orva-lens-audit 5
→ ✓ Lens 5 (dep-health): no findings
```

**Negative — wrong lens number:**
```
/orva-lens-audit 99
→ Error: lens must be 1-16 or a lens name. Run /orva-lens-audit --help.
```
