# Duplication report (token-efficiency audit, prefix TOK)

Date 2026-11-27. Two columns throughout: **WT** = working tree `fix/first-run` (pre-diet), **MAIN** = `origin/main` 219ae600 v4.19.1 (extracted read-only with `git archive` into the scratchpad). Scripts: `inventory.py`, `dup.py`, `agents_cost.py` in the scratchpad dir (read-only on the repo). Hashing = SHA-1 of file text; near-duplicates = Jaccard on 5-word shingles via 64-permutation MinHash + LSH, verified with true Jaccard >= 0.80 (0.5 pass used for the "structure-sharing" list). Paragraph blocks = blank-line-separated blocks >= 150 chars, whitespace-normalised, `.csv/.yaml` excluded. Bytes are measured; "est tokens" = bytes/4 ESTIMATE; no provider tokens measured.

Important distinction: **disk duplication (mirrors) costs no per-turn tokens**; **repeated instructions inside files that are loaded together do**. Section 1 is mostly the first kind; sections 2-4 are the second.

---

## 1. Exact duplicates

### 1.1 Across install mirrors (measured over the 2,647 non-origin/main-only inventory files)

| Metric | Value |
|---|---:|
| files / bytes inventoried (repo `rcode/`, `.rcode/`, `.claude/`, `~/.claude`, root docs) | 2,647 / 14,717,090 B |
| exact-duplicate groups | 714 (1,746 files) |
| redundant bytes (copies beyond the first) | **5,628,703 B = 38.2%** |
| of which in non-instruction `skill-other` data (scripts/assets under `~/.agents/skills`, `.rcode/skills`) | 3,011,915 B |
| redundant instruction bytes (excl. `skill-other`) | 2,616,788 B of 9,954,600 B (26.3%) |

Group membership (which trees hold identical copies), redundant bytes:

| Trees | groups | redundant B |
|---|---:|---:|
| repo `rcode/` + `.rcode/` | 207 | 1,236,062 |
| `~/.claude` + repo `rcode/` | 133 | 784,938 |
| `~/.claude` + `.rcode/` + repo `rcode/` | 198 | 2,847,002 |
| `~/.claude` + `.claude/` + `.rcode/` + repo `rcode/` | 20 | 383,472 |
| `.claude/` + repo `rcode/` | 133 | 105,873 |
| `~/.claude` only (internal) | 13 | 245,594 |
| others | 10 | 25,762 |

Mirror drift (identical vs diverged), measured by SHA-1:

| Comparison | identical | differs | absent in source |
|---|---:|---:|---:|
| `.rcode/` vs WT `rcode/`: workflows | 89 (676,548 B) | 41 (557,995 B) | 0 |
| `.rcode/` vs WT `rcode/`: references | 81 | 12 (82,445 B) | 0 |
| `.rcode/` vs WT `rcode/`: agent-rules | 32 | 5 | 0 |
| `.rcode/` vs WT `rcode/`: agents (12) | 0 | 12 | 0 |
| `.rcode/` vs WT `rcode/`: templates | 14 | 4 | 0 |
| `.rcode/skills/**/SKILL.md` (37) vs WT `rcode/skills` | 0 | 0 | 37 (path layout differs: flat vs `actions/*/`) |
| repo `.claude/agents` (45) vs WT `rcode/agents` | 27 | 18 | 0 |
| repo `.claude/commands` (116) vs WT `rcode/commands` | 114 | 2 | 0 |
| `~/.claude/agents` (49) vs WT `rcode/agents` | 0 | 46 | 3 (non-rcode) |
| `~/.claude/agents` (49) vs MAIN `rcode/agents` | **46** | 0 | 3 |
| `~/.claude/commands/rcode-*` (117) vs WT `rcode/commands` | 8 | 109 | 0 |
| `~/.claude/commands/rcode-*` (117) vs MAIN `rcode/commands` | **117** | 0 | 0 |

So: this machine's global install **is** v4.19.1 content (full profile), the repo's own `.rcode/` mirror and `.claude/` copies are stale, and the WT source is older than both. Four non-identical generations coexist (TOK-13 in CONTEXT-LOADING-TRACE.md).

### 1.2 Inside the source tree (the part that affects shipped content)

| Tree | files | exact groups | files in groups | redundant bytes |
|---|---:|---:|---:|---:|
| WT `rcode/**/*.{md,yaml,csv}` | 901 | 7 | 15 | **25,214 B** |
| MAIN | 1,007 | 6 | 13 | **23,410 B** |

WT groups (path pairs; bytes each): `skills/actions/2-plan/rcode-{create,validate}-prd/data/domain-complexity.csv` 7,324; `.../prd-purpose.md` 7,243; `.../project-types.csv` 3,145; `skills/_shared/no-autonomous-bypass.md` = `brain/best-practices/no-autonomous-bypass.md` 2,434; `research-citation-rule.md` 2,102; `state-sync-rule.md` 1,804 (WT exact; on MAIN the two `state-sync-rule.md` copies differ slightly, Jaccard 0.951 = drift in progress); `research.template.md` x3 (domain/technical/market) 581.

---

## 2. Near duplicates (Jaccard)

WT: **2** pairs >= 0.80 across all source md; MAIN: **3**.

| Jaccard | A | B | bytes |
|---:|---|---|---|
| 0.80-0.82 | `skills/actions/1-analysis/rcode-prfaq/agents/artifact-analyzer.md` | `.../rcode-product-brief/agents/artifact-analyzer.md` | 2,646 / 2,501 |
| 0.88 | `skills/core/rcode-init/resources/core-module.yaml` | `skills/core/module.yaml` | 729 / 722 |
| 0.95 (MAIN only) | `brain/best-practices/state-sync-rule.md` | `skills/_shared/state-sync-rule.md` | 1,804 / 1,810 |

Structure-sharing pairs (0.5-0.8, 4-word shingles): `rcode-edit-prd/workflow.md` vs `rcode-validate-prd/workflow.md` 0.76 (2,852/2,891 B); prfaq vs product-brief `web-researcher.md` 0.75 (1,742/1,662 B); market/domain/technical-research `workflow.md` 0.62-0.63 (about 2.2-2.3 KB each); `rcode-create-architecture` vs `rcode-create-ux-design` `step-01-init.md` 0.54 (6,661/5,724 B). **No near-duplication among `workflows/*.md` monoliths or among the 46 agent files** (the agents are thin wrappers; their repetition is in the `@`-included references, section 3.3). Whole-file near-duplicate waste is therefore small (< 25 KB); the real waste is repeated blocks.

Other near-duplicate pair that matters per turn: **`/CLAUDE.md` vs `/AGENTS.md`** - Jaccard 0.675 (5-word shingles), 45 diff lines. They have diverged: AGENTS.md has a "Naming & Branding" section (lines 49-58) that CLAUDE.md lacks, and different commit-scope lists and testing instructions. Only CLAUDE.md (8,027 B) is auto-loaded by Claude Code; AGENTS.md (7,913 B) is read by other tools. The duplication costs 0 tokens per turn but is a **drift risk for safety rules** (the "never push" section appears in both).

---

## 3. Repeated blocks

### 3.1 Totals

| Measure | WT | MAIN |
|---|---:|---:|
| paragraph blocks (>=150 chars) appearing in >= 2 distinct-content source files | 103 blocks | 112 blocks |
| bytes duplicated by those blocks `(n-1) x len` | **76,272 B** | **82,453 B** |
| repeated single lines >= 50 chars in >= 4 files (WT only measured) | 159 lines | - |
| bytes duplicated by those lines | **143,608 B** | - |
| agent `@`-include repetition (shared references re-included by 46 agents), if every agent spawns once | **492,157 B** | **313,328 B** |

(MAIN's block total is higher because the 37 new step files each carry a split-out banner; see 3.2 row "split verbatim".)

### 3.2 Top repeated blocks (text, count, duplicated bytes)

| Block text (abridged) | Files (count) | Block bytes | Duplicated bytes |
|---|---:|---:|---:|
| "CRITICAL: Reading only partial step file - leads to incomplete understanding..." + sibling "CRITICAL" lines (BMAD-style micro-file step discipline, domain-research steps) | 47 | 295 | 13,570 |
| "NEVER generate content without user input / CRITICAL: Read the complete step file / When loading next step with 'C'..." (PRD/epics/UX/architecture step files) | 21 | 347 | 6,940 |
| "If arguments are invalid, missing files, or subagent fails: - Validate inputs ... - Check that required files ex..." (workflow error footer) | 24 | 205 | 4,715 |
| "Bridge status: not currently invoked by any rcode/workflows/*.md file ..." HTML comment in skill SKILL.md | 15 | 298 | 4,172 |
| "If `INIT` is empty or `INIT.ok` is false, print error and exit: Error: rcode-tools init failed. Verify .rcode/ is installed..." | 24 | 156 | 3,588 |
| "When 'A' selected: Invoke rcode-advanced-elicitation skill / When 'P' selected: Invoke rcode-party-mode" menu | 12 (+7 in architecture steps) | 233 / 273 | 2,563 + 1,638 |
| "1. READ COMPLETELY ... 2. FOLLOW SEQUENCE ..." workflow rules | 5 | 533 | 2,132 |
| "#### EXECUTION RULES: ALWAYS halt and wait for user input after presenting menu..." | 12 | 187 | 2,057 |
| "Mandatory Initial Read: If the prompt contains a `<files_to_read>` block, you MUST use the Read tool..." (agent persona boilerplate) | 4 | 214 | 642 |
| "Status: DONE / DONE_WITH_CONCERNS / BLOCKED / NEEDS_INPUT - Objective - Key Findings" (reporting format, SEO skills) | 3 | 344 | 688 |
| MAIN only: "This step file was split verbatim out of `workflows/X.md`. Any `@path` below is a plain path, not an auto-include: use the Read tool" | 9 + 7 + 7 + 7 + 7 (plan, discuss-phase, new-project, autonomous, execute) | 190-196 | 1,140-1,496 each, ~6,134 total |

### 3.3 Repeated lines and category counts (WT lines / MAIN lines; files; line bytes) - whole `rcode/{agents,workflows,references,skills,commands,templates}`

| Category (regex) | WT files / lines / bytes | MAIN files / lines / bytes |
|---|---|---|
| commit/push rule: `git push\|never push` | 18 / 28 / 2,786 | 19 / 29 / 3,020 |
| `git add -A` / `git add .` ban | 18 / 26 / 1,171 | 20 / 26 / 1,171 |
| `--no-verify` ban | 9 / 11 / 891 | 10 / 12 / 1,125 |
| AI attribution (`Co-Authored-By`, `Generated with`) | 10 / 14 / 1,314 | 11 / 15 / 1,548 |
| atomic-commit rule | 8 / 9 / 976 | 8 / 9 / 978 |
| Karpathy guidelines mentions | 18 / 43 / 3,822 | 23 / 51 / 5,115 |
| `<files_to_read>` mandatory-read protocol | 32 / 83 / 3,611 | 33 / 83 / 3,611 |
| `STATE.md` read instructions | 54 / 176 / 14,121 | 70 / 205 / 17,007 |
| rcode-tools `INIT.ok` guard | 29 / 55 / 4,178 | 29 / 55 / 4,178 |
| banner box line `━━━━` | 48 / 200 / 31,220 | 60 / 200 / 31,220 |
| `response_language` pass-through | 18 / 57 / 7,852 | 19 / 55 / 7,888 |
| secrets/.env/credential mentions (testing/security rules) | 52 / 134 / 10,533 | 53 / 135 / 10,093 |
| "YOU MUST ALWAYS SPEAK OUTPUT In your Agent communication style..." (persona boilerplate) | 97 files, 109 B, **10,464 B duplicated** | - |

Persona boilerplate in numbers (agents): all 46 agent wrappers include the same shared preamble; WT repeated `response-style.md` (4,918 B) in 39 agents and `karpathy-guidelines.md` (874 B) in 31; MAIN replaces them with `agent-core.md` (2,857 B, 46 agents). Expanded per-agent size (own + includes; upper bound): all 46 agents 949,387 B (WT) -> 737,158 B (MAIN) (-22%); includes of `no-unauthorized-git-ops.md` (3,447 B) in 16 agents and `codebase-grounding.md` (2,936 B) in 16 remain on MAIN.

Commit rules, security, testing, memory, reporting formats in the always-on layer: `~/.claude/CLAUDE.md` (9,166 B) and repo `CLAUDE.md` (8,027 B) both state no-AI-attribution, no push/force-push, scope discipline and refactor-in-place; keyword overlap measured: "attribution" 1/1 lines, "push" 1 vs 9 lines, "Refactor" 2 vs 5, "Scope" 2 vs 4 (line-level, not identical text), so about 4 near-parallel rules are paid twice every session.

### 3.4 Quantified mechanism-level repeats (WT -> MAIN)

| Repeat | Measure | Effect of diet |
|---|---|---|
| Agent shared preamble | 39 x 4,918 B -> 46 x 2,857 B (references, expanded) | -22% agent expansion (TOK-07) |
| Listing duplicates | `.claude/{agents,commands}` copies list 28,838 chars of name+description that also exist in `~/.claude` (de-duplication by name not verified) | unchanged |
| Workflow monolith vs step files | +9-10% total bytes, deferral only (TOK-05) | open |
| Council `cat state.json` | 75,358 B in orchestrator + every panelist prompt (TOK-09) | **still open** |
| Executor Task prompt boilerplate | 7,728 B inline x plans x waves | **still open** (`execute-waves.md` identical on MAIN) |

---

## 4. Safety-critical duplicated instructions (must stay, or be replaced by an equal-strength mechanism first)

None of these may be deleted merely because they are repeated. The reason they repeat is that a subagent sees only its own definition plus its Task prompt, so each agent needs the rule in its own context.

| Instruction | Where it repeats (measured) | Why it must stay | Deterministic backstop today |
|---|---|---|---|
| Never `git push` / force-push without explicit per-push approval | CLAUDE.md, AGENTS.md (both), `~/.claude/CLAUDE.md`, `no-unauthorized-git-ops.md` in 16 agents, executor constraints, workflows (28 lines / 18 files WT) | repo's #1 rule (`CLAUDE.md` "CRITICAL: Never Push Without Explicit Human Approval") | `bash-guard` in `rcode/bin/rcode-hooks.cjs:336-458` blocks `git push`, force push (incl. `+refspec`), `--no-verify`, `reset --hard`, `clean -f`, `rm -rf` outside allowlist - **but not registered in `.claude/settings.json` nor `~/.claude/settings.json`** (TOK-10), so the prose is currently the only guard here |
| No `--no-verify`; fix hooks | 9 files WT / 10 MAIN; executor Task prompt (`execute-waves.md:216,277`) | hook-failure integrity | same bash-guard |
| No AI attribution in commits/PRs | 10 files / 14 lines; `.claude/settings.json` sets `attribution` empty + `includeCoAuthoredBy: false` (deterministic) | user-owned rule | settings `attribution` (active in the repo) and `post-commit` check `rcode-hooks.cjs:286-288` (registered only via template) |
| Stage specific files, never `git add -A` | 18 files / 26 lines | prevents committing secrets/other agents' work (parallel worktree safety) | none found: bash-guard does not match `git add -A` (Not found in `rcode-hooks.cjs:336-458`) |
| Executor commit lock + worktree base check | inline in Task prompt | correctness of parallel waves | none; script text is the only copy |
| `<files_to_read>` mandatory initial read | 32 files / 83 lines | grounding in plan (anti-hallucination) | none |
| Falsifier must not read SUMMARY/VERIFICATION | `execute-verify-phase-goal.md:75-81` | independence of verification | none (and must not be consolidated away) |
| Security: secrets/.env handling | 52 files / 134 lines | credential hygiene (user's global rule too) | none for prose; user-level `~/.claude/CLAUDE.md` |
| rcode-tools `INIT.ok` guard | 29 files / 55 lines | fail-closed when state is broken | candidate for code (section 5) |

---

## 5. Consolidation proposals that do not weaken safety

Estimated savings are bytes in the stated place; per-run saving is smaller than the file-level number because only one workflow loads per run. All are proposals, none applied.

1. **Remove exact duplicate source files** (WT 25,214 B, 7 groups): keep `skills/_shared/{no-autonomous-bypass,research-citation-rule,state-sync-rule}.md` OR `brain/best-practices/*` and repoint `@rcode/brain/best-practices/...` includes (`autonomous.md:43-44`, `executor.md:12`); move `create-prd`/`validate-prd` `data/*` (17,712 B) to one shared `data/`. Safety rules remain, one canonical copy. Tokens: 0 per turn; removes drift (MAIN already shows 0.951 drift on `state-sync-rule.md`).
2. **Make AGENTS.md the single source** and have `CLAUDE.md` contain only the Claude-specific delta plus `@AGENTS.md` (or generate one from the other in `scripts/`): kills the measured 0.675 divergence (45 diff lines) on the push/commit rules. Context cost unchanged (CLAUDE.md is the loaded file), correctness improves.
3. **Hoist BMAD-style step-discipline boilerplate** (top-line repeats: 97 + 46 + 48 + 51 + 51 + 52 lines, about 31 KB of the 143.6 KB repeated-line total) into the router/header of each step-split workflow (one read), and keep only a one-line pointer per step. Caveat: these repeated reminders are anti-drift for long micro-file flows; keep them in any step file that is loaded alone after compaction (the router says "Re-Read a step file if its content is no longer in context"). Medium risk, so do the hoist for rarely-compacted flows only.
4. **Replace repeated mechanical prose with code** (all are in section 6): banner emission (200 lines / 31,220 B), `INIT.ok` guard (55 lines / 4,178 B), executor lock/branch-check script (7,728 B per spawn), `response_language` line (57 lines / 7,852 B). Safety unaffected because the code is stricter than the prose.
5. **Remaining agent-include repeat on MAIN** (313,328 B across 46 agents): fold `codebase-grounding.md` (2,936 B x 16) and `persona-executor-mode.md` (2,581 B x 5) into `agent-core.md`-style tiered cores; keep `no-unauthorized-git-ops.md` (3,447 B x 16, safety-critical) until bash-guard is *registered by default* by install, then shrink it to a 2-line pointer.
6. **Do not consolidate**: `skill-*` sub-files under `~/.claude/skills` (read-on-demand, 0 turn-0 cost), the deliberate duplication of the "never push" rule across agent definitions (section 4), `execute-verify-phase-goal.md` falsifier independence.
7. **Mirrors**: stop shipping/keeping three copies (`rcode/`, `.rcode/`, `.claude/`) in the dev repo; the 5.6 MB redundant bytes cost disk and drift (41 of 130 `.rcode/workflows` differ), not tokens. Fix by regenerating `.rcode/` on every checkout (already gitignored per `.gitignore:53-64`), not by hand.

---

## 6. Instructions replaceable by deterministic code or hooks (evidence-based)

| Prose instruction | Occurrence (measured) | Deterministic replacement | Exists? |
|---|---|---|---|
| "Never push / no force-push / no `--no-verify` / no `reset --hard` / no `rm -rf` outside allowlist" | 28 + 11 lines | `bash-guard` PreToolUse hook | Yes, `rcode-hooks.cjs:336-458`; **not registered here** - register at install, then prose can shrink |
| "No AI attribution in commit/PR" | 14 lines | `settings.json` `attribution` + `post-commit` regex `rcode-hooks.cjs:286-288` | Yes, partially registered |
| "Stage specific files, never `git add -A`" | 26 lines | extend `bash-guard` regex | Not implemented |
| Banner emission "Open with banner `━━━ rcode ► X`" | 48 files / 200 lines / 31,220 B | `rcode-tools banner <title>` printing the box | Not found; prose only |
| "If `INIT` empty or `.ok` false, print error and exit" | 29 files / 55 lines | have `rcode-tools init` exit non-zero with the message (workflow does `|| exit`) | Partial: guard text still replicated |
| Executor commit spin-lock + worktree base verification | 7,728 B inline x each executor spawn | a `rcode-tools commit-locked`/`worktree-verify-base` subcommand | Not implemented |
| "Read STATE.md before any operation" | 54 files / 176 lines | `state brief` projection (compact JSON) instead of whole STATE; used in 6 MAIN workflows | Yes on MAIN (`state-projections.cjs`); council (`council.md:203`) and 4 others still `cat state.json` |
| Council "codebase scan target < 2k tokens" | 1 file | enforce with `head -c` in the command | prose says <2k, command prints 75,358 B |
| Mandatory initial `<files_to_read>` | 83 lines | none possible: it is an instruction to the model | n/a |
| Memory relevance/size caps at SessionStart | 1 constant | already code: `memory-select.cjs:25` (3,200 chars on MAIN) | Yes (MAIN) |

---

## Findings

### TOK-14 Whole-file duplication is mostly disk, and concentrated in mirrors
- Classification: Fully implemented (as a measurement); not a per-turn cost
- Path(s): `PROMPT-INVENTORY.csv` `duplicate_of` column; `inventory.py`
- Evidence: 714 exact groups, 5,628,703 redundant B = 38.2% of 14,717,090 B; 207 groups only repo `rcode/` + `.rcode/`; 41 of 130 `.rcode/workflows` and 18 of 45 `.claude/agents` differ from source.
- Test evidence: none found
- Maturity / limitations: inventory counts `~/.claude/skills` once by real path; non-rcode user skills (e.g. `~/.agents/skills`) are included in the totals (13 `~/.claude`-internal groups, 245,594 B).
- Architectural consequence: drift (stale `.rcode/` mirror running with newer installed agents) is a larger risk than bytes.
- Confidence: high

### TOK-15 Source-tree duplication is small; repeated blocks dominate
- Classification: Fully implemented (measurement)
- Path(s): `skills/_shared/*` vs `brain/best-practices/*`; `skills/actions/2-plan/rcode-{create,validate}-prd/data/*`
- Evidence: 7 exact groups / 25,214 B; 2 near pairs; but 103 repeated paragraph blocks (76,272 B) and 159 repeated lines (143,608 B) in WT.
- Test evidence: none found
- Maturity / limitations: paragraph-level exact match misses near-identical blocks with small edits (underestimate).
- Architectural consequence: consolidation payoff is in step-file/skill boilerplate, which loads per-run, not in whole-file merging.
- Confidence: high

### TOK-16 Diet removed shared-preamble duplication but added step-file boilerplate
- Classification: Partially implemented
- Path(s): `origin/main:rcode/references/agent-core.md`; `origin/main:rcode/workflows/*/steps/*.md`
- Evidence: expanded agent bytes 949,387 -> 737,158; include repeats 492,157 -> 313,328; MAIN repeated-block bytes 76,272 -> 82,453 (+6,181) because every step file repeats the "split verbatim ... plain path" banner (~190 B x 37 files, five workflows).
- Test evidence: none found for duplication; `test/token-budget.test.cjs` covers listing thresholds only
- Maturity / limitations: still open: council `cat state.json`, executor Task boilerplate, `no-unauthorized-git-ops.md` x16, `codebase-grounding.md` x16.
- Architectural consequence: further gains require code-based replacement (section 6), not more splitting.
- Confidence: high

### TOK-17 CLAUDE.md and AGENTS.md have diverged
- Classification: Partially implemented (no sync mechanism)
- Path(s): `/home/hanzla/development/rihal-code/CLAUDE.md`, `/home/hanzla/development/rihal-code/AGENTS.md` (Naming & Branding at AGENTS.md:49-58 missing from CLAUDE.md)
- Evidence: Jaccard 0.675, 45 diff lines, different scope lists and test instructions.
- Test evidence: none found
- Maturity / limitations: only CLAUDE.md is auto-loaded by Claude Code; AGENTS.md for other tools.
- Architectural consequence: the "never push" policy has two sources of truth.
- Confidence: high

### TOK-18 `git add -A` ban and executor commit-lock have no deterministic enforcement
- Classification: Documentation or prompt only
- Path(s): `rcode/bin/rcode-hooks.cjs:336-458` (no `git add` match); `rcode/workflows/execute-waves.md:132-290`
- Evidence: 26 prose lines ban `git add -A`/`.`; bash-guard blocks push, `--no-verify`, `reset --hard`, `clean -f`, `rm -rf` only.
- Test evidence: none found
- Maturity / limitations: low-risk extension of an existing hook.
- Architectural consequence: those prose lines are safety-critical today and must stay.
- Confidence: medium (searched the guard body by grep and read the matched region; not every line)

## Unknowns
- Whether the harness de-duplicates same-named `.claude/` (project) vs `~/.claude` agents/commands in listings.
- Near-duplicate detection used shingle MinHash with LSH (can miss some pairs near the 0.8 threshold); exact counts are SHA-1 and reliable.
- Per-block counts count files with distinct content; the same block in an exact-duplicate pair of files is counted once.
- How many of the repeated lines are in files that are *loaded together* in one run (needs per-run reference closure; only partially computed in CONTEXT-LOADING-TRACE.md).
- Provider token counts and cache behaviour were not measured.
