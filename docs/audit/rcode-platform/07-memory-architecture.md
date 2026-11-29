# 07 - Memory Architecture (Memory Bank, context engineering)

Scope: `.rcode/memory/**`, `.rcode/context/**`, `cli/lib/memory-bank.cjs`, `rcode/bin/lib/memory-{select,digest,drift}.cjs`, `rcode/bin/lib/memlog.cjs`, hooks in `rcode/bin/rcode-hooks.cjs`, memory workflows. Repo HEAD c017a1f7 (dirty tree untouched). Prefix MEM. Cross-refs: concurrency in 11, state durability in 12.

## Summary (what is code vs prose)

| Concern | Enforced by code (b) | Only instructed to an LLM (a) |
|---|---|---|
| Write memory (`init`, `update`, `distill`, `audit --fix`) | nothing | `rcode/workflows/memory-{init,update,distill,audit}.md` |
| Read/inject memory into context | `memory-select.cjs`, `rcode-hooks.cjs` session-start / pre-compact | - |
| Distillate freshness | `memory-digest.cjs` computes a digest; age warning in `memory-select.cjs` | comparing digest to frontmatter, regenerating |
| Drift (memory vs code) | `memory-drift.cjs` heuristics + once-per-session nudge | resolving drift |
| Secrets / conflicts / per-agent scope | nothing | one line "No secrets, tokens, or PII" in `.rcode/memory/INDEX.md:~45` |

Net: the Memory Bank is a git-tracked markdown tree. Code only reads it and scores it; every mutation is an LLM following a workflow. There is no locking, no schema, no redaction, no validation on write.

## Layout (verified on disk)

`.rcode/memory/`: `INDEX.md`, `project/{stack,decisions,glossary}.md`, `people/{team,stakeholders}.md`, `milestones/current.md`, `incidents/known-issues.md`, `distillates/{project,stack}.distillate.md`, empty `change-records/`, `incidents/post-mortems/`, `milestones/archive/` (`.gitkeep` only). Total source ~36 KB; tracked in git (`git ls-files .rcode/memory`; gitignore.cjs:83 comment lists what to commit). A different, older "memory bank" also exists: `.rcode/context/{active,project-brief}.md` (staleness handled by `cli/lib/memory-bank.cjs`) - two systems share the name "memory bank" (see MEM-06).

## Findings

### MEM-01 Memory Bank write paths are LLM workflows with no executable enforcement
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/memory-update.md:1-92 (steps 1-5); memory-init.md; memory-distill.md:30-100; memory-audit.md:120-135
- Evidence: memory-update says "append-only ... Insert above `<!-- Append new entries above this line -->`", "Allow only field-level updates" for `milestones/current.md`; the only guarantees are "Exactly one file changed" post-conditions that nothing checks. No `memory-*` subcommand in `rcode-tools.cjs` writes memory files (only `memory-digest` at rcode-tools.cjs:4075 exists, read-only).
- Test evidence: test/memory-templates.test.cjs (template shape only); no test of append behaviour.
- Maturity / limitations: append-only is a convention. A model can rewrite `decisions.md`; nothing detects deletion.
- Architectural consequence: memory integrity depends on model compliance. Any claim that memory is "append-only" or "lossless" is unverifiable by tooling.
- Confidence: high

### MEM-02 Relevance-ranked ambient injection (selector) is implemented and tested
- Classification: Fully implemented and tested
- Path(s): rcode/bin/lib/memory-select.cjs:17-20, 134-166, 186-243, 264-275; rcode/bin/rcode-hooks.cjs:1220-1236 (session-start), 572-587 (pre-compact, budget 600)
- Evidence: score = `keywordScore*2 + pathScore*1.5 + 10/(1+ageDays)`; terms come from active phase label/name/goal, git branch, basenames of files in last 5 commits. Budget default 1500 tokens (chars/4), override `memory_inject_budget` in `.rcode/config.yaml`. Pure heuristics, no LLM/network, `execSync git` with 2-3 s timeouts.
- Test evidence: test/memory-select.test.cjs (18 cases), test/precompact-hook.test.cjs (3).
- Maturity / limitations: tokens estimated as chars/4 (no tokenizer). Recency term gives a fresh-mtime file up to +10, which can dominate keyword score for small projects; `git clone`/worktree checkout resets mtimes, so recency is meaningless on a fresh clone (the same flaw `memory-digest.cjs:9-14` documents for digests).
- Architectural consequence: deterministic, cheap, and safe to run in hooks. Retrieval quality is a heuristic; there is no embedding/BM25, and no way to pin "always load this".
- Confidence: high

### MEM-03 Session-start memory injection is silently skipped when there is no active phase
- Classification: Partially implemented
- Path(s): rcode/bin/rcode-hooks.cjs:1199-1243 (early `process.exit(0)` at 1204 no state.json, 1206 unparsable state, 1208 `!phaseLabel`)
- Evidence: memory injection block (1220-1236) is reached only after a phase label resolves. A freshly installed project, a repo whose `state.json` is corrupt (see 12), or one with `phases: []` gets no memory even if `.rcode/memory/` is populated.
- Test evidence: none found for session-start (grep "session-start" in test/ hits only precompact-hook.test.cjs); hook-supersede.test.cjs covers wiring, not output.
- Maturity / limitations: pre-compact does not have this gate, so behaviour differs between the two hooks. INDEX.md:5 describes injection as unconditional ("when this directory exists and has content").
- Architectural consequence: a corrupt state.json removes both the status primer and memory in one failure; memory availability is coupled to workflow state.
- Confidence: high

### MEM-04 Over-budget behaviour: head-truncation, one large file starves the rest, no tiered loading
- Classification: Partially implemented
- Path(s): rcode/bin/lib/memory-select.cjs:168-175, 222-240; listMemoryFiles 39-62 (includes distillates AND their sources)
- Evidence (live run, read-only: `selectMemoryChunks(cwd)` on this repo): one chunk returned - `.rcode/memory/distillates/project.distillate.md`, 1500 tokens, score 290.6, `totalTokens 1500 / budget 1500`. The distillate is 10,944 bytes (~2,736 tokens) so ~45% is cut by `content.slice(0,maxChars)+"...(truncated)"`; no other memory file (decisions, known-issues, milestone) is injected at all. Truncation is head-biased, cutting whatever sections come last.
- Test evidence: memory-select.test.cjs covers budget/truncation basics; not the starvation case.
- Maturity / limitations: INDEX.md "Token budget guide" promises INDEX -> distillate -> `project/` tiers; the code has one flat ranking and no INDEX-first step. A distillate and its own sources can both score high and be injected redundantly when budget allows. No whole-file vs section granularity (no chunking despite the name `selectMemoryChunks`).
- Architectural consequence: when memory exceeds the budget the system degrades by truncation, not summarisation or section selection. Highest-scoring file wins everything. Recommend section-level chunking by heading and a per-file cap.
- Confidence: high

### MEM-05 Distillate staleness: digest exists but nothing compares it; stale distillate is injected with only an age warning
- Classification: Partially implemented
- Path(s): rcode/bin/lib/memory-digest.cjs:20-72; rcode/bin/lib/memory-select.cjs:20, 252-261; rcode/bin/rcode-tools.cjs:4075; rcode/workflows/memory-audit.md:76-81; rcode/skills/core/rcode-memory-distill/SKILL.md:34; server/lib/scanner.js:770-780
- Evidence: distillate frontmatter `generated-at: 2026-09-02T09:34:42Z` (today 2026-11-27 = 86 days; `STALE_DISTILLATE_DAYS=30` so the injected block is prefixed "memory distillate is 86 days stale - run /rcode-memory-distill"). Live digest check: frontmatter `source-digest: 0fd4c0ca...` vs `rcode-tools memory-digest project` -> `d1c0c75c...` (mismatch, sources changed since). The distillate also still states "v4.16.1" and "zero RUNTIME deps" while package.json:79-81 now lists runtime dep `ws`.
- Test evidence: none for memory-digest (no test references computeDigest/memory-digest); scanner-memory-bank.test.cjs covers the dashboard's git-commit-time staleness.
- Maturity / limitations: (1) The age warning is a text line inside `additionalContext`; the stale content is injected anyway and the model decides what to do. (2) Only the LLM-run `memory-audit` step compares digest to frontmatter; no hook, doctor check, or CLI does. (3) Contradictions: SKILL.md:34 still says digest is "of source file mtimes" (the bug #1065 fixed); scanner.js:770-780 says no deterministic script exists to reproduce the digest, but memory-digest.cjs does. (4) `memory-digest` has two fixed source sets (`SOURCE_SETS`, memory-digest.cjs:20-33) hard-coded separately from the `source-files:` list in each distillate.
- Architectural consequence: freshness is detectable cheaply and deterministically (the building block is right) but never enforced; a 3-month-old distillate keeps being the highest-ranked injected context. Wire digest-vs-frontmatter into the selector (skip or demote a mismatching distillate in favour of its sources) and into `doctor`.
- Confidence: high

### MEM-06 Second "memory bank" (`.rcode/context`) has fingerprint staleness, tested, but writes state.json outside the state lock
- Classification: Implemented but insufficiently tested
- Path(s): cli/lib/memory-bank.cjs:32-35 (thresholds 20 commits / 14 days), 159-173, 197-206 (`writeFingerprint`), 231-358 (`checkStaleness`); cli/context.js:25-58, 208; cli/doctor.js:343
- Evidence: `writeFingerprint` does `readState` (plain `JSON.parse`) then `writeJsonAtomic` (cli/lib/fsutil.cjs:32-72: `wx` tmp, fsync, rename) of the whole `.rcode/state.json`. It does not take `state.json.lock` that `state-io.cjs:217-238` uses and does not pass through `migrateState`. Result: read-modify-write of the shared state file by a second writer with a different protocol.
- Test evidence: test/lib/memory-bank.test.cjs, test/install-batch5-regressions.test.cjs (fingerprint/staleness logic); no concurrent-writer test.
- Maturity / limitations: stale-reason logic is sound (manifest hash, top-level dir hash, commits since, days since). Distinct from `.rcode/memory/` drift in memory-drift.cjs (different thresholds: 14 days here vs 30 days `STALE_INDEX_DAYS`, memory-drift.cjs:14 vs 30 days in memory-select). Three different "stale" thresholds (14, 30, 30) for three artefacts.
- Architectural consequence: the term "memory bank" is overloaded; unify naming and route all state.json writes through one locked writer (see 12).
- Confidence: high

### MEM-07 Drift detector (memory claims vs repo) is implemented and tested, but advisory only
- Classification: Fully implemented and tested
- Path(s): rcode/bin/lib/memory-drift.cjs:109-231; rcode/bin/rcode-hooks.cjs:178-225 (nudge once per session, `drift` subcommand)
- Evidence: detects (a) a stack.md-named package removed from package.json, "zero runtime dependencies" claim vs non-empty `dependencies`; (b) backtick-quoted paths that no longer exist; (c) INDEX.md "Last updated" older than 30 days (INDEX.md says 2026-09-03, so it already trips). Whole thing wrapped in fail-open try/catch (memory-drift.cjs:226-228).
- Test evidence: test/memory-drift.test.cjs (28 cases).
- Maturity / limitations: only `stack.md` and `decisions.md` are checked, only paths and package names (regex over backticks). The "zero runtime dependencies" check should currently fire against package.json:79-81 (`ws`); I did not run it. Drift is reported to the model as a nudge; it never edits memory or blocks.
- Architectural consequence: good cheap guardrail; coverage is narrow and the remedy path is still an LLM following `memory-update`.
- Confidence: medium (did not execute the drift checker)

### MEM-08 No locking or atomic write for Memory Bank files; concurrent writers are unprotected
- Classification: Not implemented
- Path(s): grep for `renameSync|.tmp|flock|lock|O_EXCL|wx` over cli/, rcode/bin/, server/ finds none touching `.rcode/memory/**`. Prose writes: memory-update.md Step 3.
- Evidence: memory files are edited by an LLM via Read+Edit (memory-audit.md:111 "use file Read+Edit"). Two agents in the same checkout editing `decisions.md` rely on the editor tool's exact-match failure. In separate worktrees each has its own copy and the merge is a normal text merge (append-above-marker pattern makes two appends at the same marker a guaranteed conflict).
- Test evidence: none found.
- Maturity / limitations: append-marker design makes conflicts deterministic rather than silent, which is the best that can be said. `memory-audit --fix` makes one git commit per fix (memory-audit.md:120-125), so it also writes to git history under agent control.
- Architectural consequence: acceptable for a single-writer human+one-agent flow; incompatible with parallel agents writing memory. Parallel agents should return memory deltas to the orchestrator, which applies them serially (no code does this today).
- Confidence: high

### MEM-09 Secret protection and prompt-injection hygiene: absent
- Classification: Not implemented
- Path(s): rcode/bin/lib/memory-select.cjs:208-216 (reads file, injects verbatim); `.rcode/memory/INDEX.md` "Constraints: No secrets, tokens, or PII"; no match for `secret|redact|credential` in memory-*.cjs, memory-*.md workflows or skills (grep).
- Evidence: the only control is one sentence in INDEX.md. Memory is git-tracked (gitignore.cjs:83) and every file is injected verbatim into `additionalContext` at session start. A secret pasted by a model or human into `known-issues.md` is committed and re-injected into every session; a malicious memory line (e.g. via a merged PR) becomes trusted system-adjacent context.
- Test evidence: none found.
- Maturity / limitations: no pre-commit scan, no injection allow-list, no marking of injected memory as untrusted data.
- Architectural consequence: treat `.rcode/memory/**` as a trust boundary. Minimum: regex secret scan in `memory-update` path and in selector before injection; wrap injected text in a "data, not instructions" envelope.
- Confidence: high

### MEM-10 Scopes: project and run scopes exist; per-agent memory does not; cross-project log exists; no conflict resolution
- Classification: Partially implemented
- Path(s): rcode/bin/lib/memlog.cjs:23-124 (run scope, `.planning/MEMLOG.md`); rcode/bin/lib/state-io.cjs:289-311 (global `~/.rcode/decisions.jsonl`); `.rcode/memory/**` (project); `.rcode/HANDOFF.json`, `.rcode/.continue-here.md` (session)
- Evidence: no `memory/agents/` directory, no per-agent store; `.rcode/agents*/` hold prompts/rules, not memory (verified by listing). Global scope is an append-only JSONL of decisions across projects (`appendFileSync` of a single line - safe for concurrent appends on local POSIX). Memlog: `appendFileSync` one table row (memlog.cjs:69-72); its comment correctly argues append beats read-modify-write. Conflict handling is "a wrong entry is followed by a correcting entry" (memlog.cjs:14-16) and memory-audit Check 4 (stack vs decisions, memory-audit.md:60-66), which is an LLM check.
- Test evidence: test/memlog-customize.test.cjs (7 cases); no test for global decisions log concurrency.
- Maturity / limitations: memlog and `state.decisions[]` and `.rcode/memory/project/decisions.md` and `~/.rcode/decisions.jsonl` are four overlapping decision records with no reconciliation (memlog.cjs:18-20 says "does NOT replace" the others). Memlog lives under `.planning/` (gitignore partly) rather than `.rcode/memory/`.
- Architectural consequence: the append-only JSONL pattern already used for the global log and memlog is the right primitive for run state (see 12); consolidate the four decision stores.
- Confidence: high

### MEM-11 Recovery after compaction/restart/branch switch/worktree merge: compaction path is code; resume path is prose with a path mismatch
- Classification: Partially implemented
- Path(s): rcode/bin/rcode-hooks.cjs:460-590 (pre-compact), 524-526 (HANDOFF write); rcode/workflows/resume-work.md:84-136; rcode/workflows/pause-work.md:115-117; `.rcode/HANDOFF.json` (tracked in git)
- Evidence: (1) pre-compact writes `.rcode/HANDOFF.json` unconditionally with a fixed `.tmp` name and no fsync, overwriting any richer handoff `pause-work` wrote to the same path (different schemas: pause-work has `blocking_constraints`, `uncommitted_files`, `next_action`; pre-compact has `incomplete_tasks`, `recent_commits`). (2) resume-work.md:87 reads `.planning/HANDOFF.json`, but both writers use `.rcode/HANDOFF.json`, so the "primary resumption source" is never found by its own reader. (3) `.rcode/HANDOFF.json` in the repo is generated 2026-05-22, tracked by git (`git ls-files`) despite being in the ignore block (ignore does not untrack), so a clone carries a 6-month-old handoff for a different phase. (4) Hard-crash recovery relies on `SPRINT.md` without `SUMMARY.md` plus `EXECUTION-LOG.md` (resume-work.md:92-110), which is written only by executor prose (rcode/agents/rules/executor/execution-flow.md:82); `rcode-tools.cjs:655-668` explicitly says no code tracks subagent completion.
- Test evidence: precompact-hook.test.cjs (3 cases, write path only); no test of resume-work.
- Maturity / limitations: branch switch: memory is branch-local content (it is in git), selector uses branch name as a ranking term only. Worktree merge: memory files merge as text; `.rcode/state.json` also tracked and will conflict (see 11, 12). Compaction survival injects up to 600 tokens of ranked memory plus the handoff pointer.
- Architectural consequence: the compaction half works; the resume half reads a path nobody writes. Fix path, add `session_id`/`branch`/`head` stamps to HANDOFF so a stale one is rejected, untrack it.
- Confidence: high

## Context-exhaustion behaviour (summary)
- Injected memory is capped (1500 / 600 tokens) and truncated (MEM-04). `compact-nudge` / `pre-tool-use` only print "consider /compact" (rcode-hooks.cjs:1128-1142).
- Nothing measures real context use; `estimateTokens` is chars/4. No automatic compaction, no memory demotion as context fills.
- After `/compact` the PreCompact hook output is the only continuity signal beyond what the host keeps.

## Unknowns
- Whether `/rcode-memory-update` or `/rcode-memory-distill` are ever dispatched headlessly with concurrent agents (would need orchestrator transcripts).
- Whether Claude Code actually delivers `hookSpecificOutput.additionalContext` for `PreCompact` (host-defined; code emits it, host behaviour not verified).
- Real-world token cost of the INDEX "full bank" tier (not measured).
- memory-drift on this repo (not executed; `ws` dependency contradiction inferred from reading code and package.json).
