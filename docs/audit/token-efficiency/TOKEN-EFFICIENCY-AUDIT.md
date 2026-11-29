# rcode token-efficiency and latency audit: synthesis

Date 2026-11-27. Audited tree: `fix/first-run` HEAD c017a1f7 (v4.17.0 + 13 commits, "pre-diet"). Comparison: `origin/main` 219ae600 (v4.19.1, "token diet"). `~/.claude` on this box is byte-identical to origin/main v4.19.1 content but installed under the FULL profile.

Labels used everywhere: **MEASURED** (script or execution; bytes/ms, or the one historical LLM run), **ESTIMATED** (derived: bytes/4, prose-derived spawn counts, n=1 extrapolation), **PROPOSED** (no baseline). No LLM was run for this audit; no provider token count was measured. The only real LLM numbers anywhere are one n=1 run: 202,858 tokens, 5 spawns, 49 tool calls, 455 s (`.planning/audits/AUDIT-golden-path.md:22-26`). Prompt caching is not modelled, so every "tokens" figure below overstates billed input for repeated static prefixes by an unknown amount.

---

## Executive summary: the ten questions

**1. Why does rcode use excessive tokens?** Five mechanisms, all structural, none tied to task size:
- *Fixed turn-0 context* (MEASURED bytes): a typo fix opens with 78,811 B (~19.7k tok est) of which 41,978 B (53%) is rcode (listings of 102 skills/48 agents/121 commands plus a 6,427 B SessionStart memory block). The task needs at most ~18.6 KB.
- *Orchestrator instruction closure* (MEASURED bytes, include expansion unverified): `/rcode-plan` ~112-140 KB, `/rcode-execute` ~75-135 KB loaded into the main session.
- *Per-spawn static payload* (MEASURED bytes, upper bound): planner 29.5-35 KB, executor 79-86 KB including the 41.8 KB `execute-sprint.md`; paid again per sprint and per wave.
- *Fixed spawn topology* (prose-derived): plan 4-6 spawns default, execute N+3, regardless of task triviality. The golden path spent 202,858 measured tokens on 5 spawns to ship one paragraph.
- *Raw state dumps and read amplification*: council `cat`s the 75,358 B state.json (`council.md:203`, verified); reviewer, verifier and falsifier each re-read the same SUMMARY/SPRINT/source.

**2. Why is it slow?** Wall-clock is LLM turns, not code. MEASURED: hooks cost 33-122 ms per event and rcode-tools calls 35-60 ms (negligible vs LLM latency). The one measured end-to-end number: 455 s across 5 sequential spawns (executor 237 s, reviewer 35 s, verifier 37 s, planner+checker 146 s; n=1). Contributors (prose-derived): serial chains where steps are independent (panel then checker; verifier then falsifier, LAT-19), serialized executor dispatch per wave, and human gates (plan 8, execute 4, new-project 12 `AskUserQuestion` mentions).

**3. Top overhead components (ranked by MEASURED bytes, per affected run):**
1. Executor/planner spawn static payload (79-86 KB per executor spawn, upper bound).
2. Orchestrator workflow closure (plan ~140 KB, execute ~135 KB, upper bound).
3. Always-on listing (rcode 35,551 chars installed; 8,146 chars minimal).
4. SessionStart memory (6,427 B WT; 2,776 B main).
5. Raw state dumps (75,358 B vs 5,031 B `state brief`).
6. Hooks: tokens negligible, latency small, but three of them may be no-ops (Q4).

**4. Measured vs estimated.** MEASURED: all byte sizes above; hook/CLI ms; SessionStart 6,427 B (re-run by me, matches); `token-budget.cjs` listing 2,112 (minimal) / 8,043 (full) est tokens on origin/main (re-run by me); plan/execute step-file totals (+10.2% / +9.2%); the n=1 historical run. ESTIMATED: every token figure derived from bytes/4; spawn counts; time savings. UNMEASURED (explicit nulls in `BENCHMARK-BASELINE.json`): provider tokens per task, cache hit rate, per-spawn tokens/latency on the current version, harness system prompt and MCP schema cost, quality per agent. rcode cannot self-measure today: `cost-track` and `stop` read `input.usage`, which Stop payloads probably do not carry (UNVERIFIED), and no `cost.jsonl` exists (verified).

**5. What can be removed or loaded selectively?** Load selectively (all already built on origin/main or small to build): minimal profile (-74% rcode listing+hook bytes), `state brief` (-93% per call), step files (defer, do not shrink), conditional refs. Remove from routine paths (judgment, not measured): plan panel and checker for single-sprint/doc work; reviewer for docs-only; falsifier when verifier evidence is trivial; 4 parallel researchers for known stacks. Do not remove: falsifier independence, `bash-guard`, attribution/push rules (no deterministic backstop is registered on this box, TOK-10).

**6. Unnecessary agents/workflows for routine tasks?** Yes, by topology: a one-file doc change walks init, add-phase, plan (planner, panel, checker), execute (executor, reviewer, verifier, falsifier). `/rcode-quick` already runs 0 spawns but still carries 29.8 KB of instructions (~7.5k tok est). The marginal quality of each agent is NOT measured anywhere in the repo (LAT-05/06); the one cited value case is 4 real defects found by the panel in one project (`plan.md:675-690`). So "unnecessary" here means "not shown necessary for L0/L1 work", and L3 keeps everything.

**7. What becomes deterministic software?** Highest value: task router/level classifier, `verify run` (exit codes as evidence), SPRINT schema and ownership lint, `changed-files`, state projections everywhere, executor lock/branch-check scripts, banners and INIT guard, spawn/token budget counter. Pattern confirmed by the repo's own repair code: "state is code, sequencing is prose" (`autonomous.md:505-520`). Details: `DETERMINISTIC-CANDIDATES.md`.

**8. Expected impact per optimization (ESTIMATED ranges; see backlog for every item):**
| Optimization | Quantity | Range | Label |
|---|---|---|---|
| Minimal profile everywhere | rcode-attributable turn-0 bytes | -74% (41,978 to 10,922 B); total turn-0 -39% | ESTIMATED from MEASURED bytes |
| `state brief` replacing raw cat | bytes per replaced call | -93% (75,358 to 5,031 B) | ESTIMATED from MEASURED bytes |
| Router + L0/L1 fast path | spawns per trivial task | 5 to 0-1 | PROPOSED (topology prose-derived) |
| Router + L0/L1 fast path | wall-clock, trivial task | -48% if only the executor remains (455 to ~237 s); inline unmeasured | ESTIMATED from n=1 |
| Plan tiering (L2) | plan spawns | 4-6 to 1-3 | ESTIMATED |
| Executor boilerplate to scripts + sprint-doc split | static bytes per executor spawn | -9% to -40% of 79-86 KB | ESTIMATED, low confidence |
| Hook multiplexing | ms per tool event | -35 to -70 ms | ESTIMATED |
| Context engine | fewer exploration turns | unknown | PROPOSED |
None of these is a measured saving of billed tokens. Realized savings are expected to be smaller than the byte reductions because of prompt caching and because task data (code read, test output) is untouched by any of them.

**9. Highest-ROI changes (effort-adjusted):** (1) OPT-00 measurement (S, unlocks truth); (2) OPT-01 minimal profile on this box (S, zero code); (3) OPT-02 state projections everywhere plus lint (S); (4) OPT-03/04 deterministic router with fixed matching (M/S); (5) OPT-05 register guard hooks by default (M, safety, enables shrinking prose); (6) OPT-11 `verify run` (M, saves tokens and adds evidence). Full list: `OPTIMIZATION-BACKLOG.json`.

**10. Smallest release that materially helps:** "R1": OPT-01 (nudge only; the default-minimal postinstall is already in v4.19.1 per CHANGELOG line 8, not re-verified by running an install), OPT-02, OPT-04 + OPT-03 in advisory mode, OPT-05, OPT-06 plus OPT-20 gate. No new agents. Claims about R1 are allowed only after OPT-00. See `PERFORMANCE-ROADMAP.md`.

---

## 1. Spot-check log (synthesis agent re-verification)

| # | Claim in source docs | My check | Result |
|---|---|---|---|
| 1 | SessionStart hook emits 6,427 B (WT) | ran `rcode/bin/rcode-hooks.cjs session-start` in a scratchpad copy (git-init'd, HOME/TMPDIR redirected) piped to `wc -c` | 6,427 B: matches |
| 2 | prompt-router emits 0 B for a trivial prompt | same harness, `{"prompt":"fix a typo in README"}` | 0 B: matches |
| 3 | `council.md:203` cats state.json; 75,358 B | `sed -n 203p`, `wc -c .rcode/state.json` | `test -f .rcode/state.json && cat .rcode/state.json`; 75,358 B: matches |
| 4 | step files defer, +10% | `git show origin/main:` sizes | plan 62,943 to 3,009+66,328 = 69,337 (+10.2%); execute 54,761 to 2,317+57,482 = 59,799 (+9.2%): matches |
| 5 | token-budget gate numbers | `git archive origin/main`, ran `scripts/token-budget.cjs --json` with 6 npm deps stubbed as no-op modules in the scratchpad (no install) | listing minimal 2,112 / full 8,043 est tok; direct plan 925, execute 757, quick 2,664, do 2,693. CHANGELOG says 2,113 / 8,318 for an isolated-HOME install: minimal matches; full differs by 275 tok (3.3%), plausibly installed-vs-source scope (sidebar stubs). Not a contradiction, but quote "about 8.0-8.3k" |
| 6 | classify-plan false positive | `rcode-tools classify-plan --files=scripts/build.cjs --objective="tweak build script"` | `frontend` / `rcode-haitham` (cause: `f.includes('ui')` at `rcode-tools.cjs:2236`): confirmed; `README.md` correctly `other` |
| 7 | no cost telemetry on this box | `ls .rcode/telemetry ~/.rcode/logs` | both absent: confirmed |
| 8 | golden-path numbers | read `.planning/audits/AUDIT-golden-path.md:22-26` | 202,858 hard; 262,500 = incl. estimate |
| 9 | main caps SessionStart at 3,200 chars | `grep SESSION_START_MEMORY_MAX_CHARS` on origin/main `memory-select.cjs:25` | present; the 2,776 B output figure itself I did NOT re-run |

### Discrepancies found
- **D1 (brief vs code).** The task brief points memory selection at `cli/lib/memory-bank.cjs`. It is not there: selection/ranking/injection is `rcode/bin/lib/memory-select.cjs` (`selectMemoryChunks`, `scoreFile`, `buildQueryContext`). `cli/lib/memory-bank.cjs` exports `computeFingerprint/writeFingerprint/checkStaleness` for the older `.rcode/context` bank (MEM-06). The context-engine design plugs into `memory-select.cjs`.
- **D2 (headline token cost).** CHANGELOG and `16-cost-and-resource-management.md` call the golden path "about 262,500 tokens ... measured from the harness". Only 202,858 is hard (5 subagent `usage` blocks); the other ~59.6k is an orchestrator estimate (`AUDIT-golden-path.md:22-26`). This audit uses 202,858.
- **D3 ("15.3k to 0.9k" for /rcode-plan).** True only as command+one-level-include cost (`token-budget.cjs` header says nested includes are not counted). Whole workflow bytes went UP ~10% (check 4). Quote the fixed-listing delta and "deferred", not run cost (LAT-04).
- **D4 (CHANGELOG "about 2.5k tokens per planner/executor spawn").** LAT-02 measured -4.9 KB for the executor (~1.2k tok est) and -2.9 KB for the planner. I did not re-measure; treat the 2.5k claim as unreproduced.
- **D5 (full-listing number).** 8,318 (CHANGELOG) vs 8,043 (script on source): see check 5.
- **D6 (default-minimal claim vs this box).** CHANGELOG line 8 says the global postinstall was defaulting to full and was fixed in 4.19.1; this box shows full content, so it predates the fix. I did not run an install to confirm the fix.
- **D7 (hooks "registered").** Hooks that would give deterministic guarantees (`bash-guard`, `post-commit`, `cost-track`) are not registered in `.claude/settings.json` or `~/.claude/settings.json` (TOK-10). Several docs describe the guarantees as if active.
- **D8 (path nit).** `plan-effort-tier.md` is under `rcode/workflows/`, though the context trace lists it with references; sizes unaffected.

## 2. Evidence sections

### 2.1 Where the bytes are (MEASURED unless stated)
Per-task fixed context and its post-diet projection:

| Item | Full profile (this box) | Minimal on origin/main |
|---|---:|---:|
| Global CLAUDE.md + RTK.md | 10,130 B | 10,130 B (not rcode) |
| Repo CLAUDE.md | 8,027 B | 8,027 B |
| Auto-memory index | 5,718 B | 5,718 B (not rcode) |
| Skill/agent/command listings | 48,509 chars (rcode 35,551) | 21,104 chars (rcode 8,146) |
| SessionStart | 6,427 B | 2,776 B (reported, not re-run) |
| **Total (est tok)** | **78,811 B (~19.7k)** | **47,755 B (~11.9k)** |
| rcode-attributable | 41,978 B | 10,922 B (-74%) |

36.8 KB of the minimal-profile total is not rcode's to cut. Therefore no rcode change can deliver "70% off bootstrap" for the whole turn-0; it can deliver ~74% of the rcode part and ~39% of the total (already available).

Orchestrator closure and spawn payloads (upper bounds; whether Claude Code expands `@` inside included files and agent definitions is UNVERIFIED): see `CONTEXT-LOADING-TRACE.md` sections 3.1-3.4 and `AGENT-OVERHEAD-ANALYSIS.md` LAT-02/03. The executor row is the largest single recurring item and is unchanged on origin/main (`execute-waves.md` identical, 25,049 B).

### 2.2 Spawn topology and what is enforced
Spawn counts (plan 4-6, ~11 static max per pass, execute N+3, council 3 + conditional Round 2, new-project 7) are prose; no code enforces or counts them (LAT-01). Only classification of executor subtype is code (`classify-plan`). Consequence: cost and latency cannot be bounded or predicted, and no budget gate exists (LAT-31, SEC-33). Existing bounds that are real: revision loop cap (1 yolo, 3 guided), `research_by_default: false`, effort-tier auto-skip of verify for single clean sprints, council scorer max 3-4.

### 2.3 Latency
Hooks (MEASURED, quiet WSL2): node floor 26 ms median; session-start 94; prompt-router 122 (runs on every prompt, emitted 0 B in 5 of 6 probes); pre-compact 98; stop-verify 56 (scales with dirty tree: 483 ms once in a copied tree); others 33-36. Per tool event 1-3 node starts (~35-125 ms); a 100-Bash session adds ~7 s (ESTIMATE). rcode-tools: 35-60 ms per call, 12-25 calls per workflow ~1 s. Conclusion: CLI-ification saves tokens and LLM round trips, not process time. Critical path of execute is serial over waves plus review, verify, falsify and human gates (LAT-18..22).

### 2.4 Measurement gap (the root problem)
`cost-track` (`rcode-hooks.cjs:746-775`) and `stop` (`:1154-1190`) read `input.usage`; the Stop payload as documented carries `transcript_path` and `stop_hook_active` (UNVERIFIED here), the fixture in `test/cost-track-hook.test.cjs:35` is synthetic, no output file exists, and the hooks are not registered here. `post-commit` reads `output` where PostToolUse carries `tool_response` (LAT-41). So three hook processes may be no-ops. A second logger hard-codes $3/$15. All savings claims across CHANGELOG and this audit therefore rest on chars/4.

### 2.5 Duplication
Disk duplication (5.6 MB, 38.2% of inventoried bytes) is mostly mirrors and costs no tokens; it costs drift (4 generations coexist, TOK-13/14). Per-run duplication is repeated blocks: 76,272 B in 103 paragraph blocks and 143,608 B in 159 repeated lines (WT), include repetition across agents 492,157 to 313,328 B (-36%) after `agent-core.md`. Safety-critical repeats (never push, no `--no-verify`, no attribution, specific-file staging) must stay until a registered hook backs them (DUPLICATION-REPORT section 4). `git add -A` has no deterministic guard at all (TOK-18).

### 2.6 Tool output
Largest controllable item: state dumps (75,358 B). Unbounded forms listed in LAT-38 (verify logs, regression gates, VERIFICATION.md cat). The `pre-tool-use` "large-read" hook is a filename regex, not a size check, and is not in the template (LAT-40). Rule for every proposal: compress successes only; failures, exit codes, stderr tails, critical/high findings stay verbatim with an artifact path.

### 2.7 Targets from the brief vs the data
Evaluated in `PERFORMANCE-ROADMAP.md` section 2 with revised targets. Summary: 70% bootstrap is met for the rcode part by the minimal profile (not for total turn-0); 80% redundant instructions is not feasible while safety prose has no live backstop; 50% routine tokens, 40% time and 60% agent invocations are plausible only for L0/L1 and must be validated by OPT-00.

## 3. Companion deliverables
`BENCHMARK-BASELINE.json`, `BENCHMARK-RESULTS.md` (nothing run), `CONTEXT-ENGINE-ARCHITECTURE.md`, `ADAPTIVE-EXECUTION-DESIGN.md`, `TOKEN-BUDGET-DESIGN.md`, `OPTIMIZATION-BACKLOG.json` (25 items, OPT-00..OPT-24), `PERFORMANCE-ROADMAP.md`.

## Unknowns
- Provider token counts, cache hit rates, harness prompt and MCP schema costs.
- Whether `@` includes expand inside included files, agent definitions and Task prompts; behaviour on missing include (21 dangling `@rcode/` refs in WT, TOK-08).
- Real Stop/PostToolUse/PreToolUse payloads and whether hook stderr reaches the model; whether a PreToolUse matcher on the Task/Agent tool can deny spawns.
- Marginal quality of any agent; classifier accuracy on real prompts.
- `rcode doctor --tokens` output; main's SessionStart 2,776 B was reported, not re-run by me.
- Whether the v4.19.1 postinstall actually installs minimal (CHANGELOG claim only).
