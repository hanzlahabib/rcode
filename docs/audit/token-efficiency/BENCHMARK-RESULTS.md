# Benchmark results and protocol

Date 2026-11-27. **Status: NO LLM BENCHMARK HAS BEEN RUN FOR THIS AUDIT. There are no results in this file and none are invented.** Running the protocol below spends tokens and requires OWNER AUTHORIZATION (section 6). Model policy for every run: Sonnet 5.5 (`claude-sonnet-5-5`) only. Note `benchmarks/bench.cjs` defaults to `haiku`, which the owner policy forbids; do not reuse it unmodified.

## 1. What has and has NOT been run

| Item | Run? | Data | Limits |
|---|---|---|---|
| Static byte inventory (2,756 files) | yes | `PROMPT-INVENTORY.csv` | bytes, not tokens |
| SessionStart / prompt-router / hook ms, rcode-tools ms | yes (scratchpad copies) | `LATENCY-PROFILE.md` | WSL2, partly under load |
| `scripts/token-budget.cjs` on origin/main (deps stubbed) | yes, by synthesis | minimal 2,112 / full 8,043 est tok | chars/4 listing + one include level |
| `rcode doctor --tokens` | **no** | none | not run; may define overhead differently |
| Live hook payload capture | **no** | none | OPT-00 step A |
| Any LLM run on any task tier, any arm | **no** | none | needs authorization |
| Cold vs warm cache comparison | **no** | none | |
| Variance of any metric | **no** | none | |
| Historical single run (2026-08-08, older version) | yes, not by this audit | 202,858 tokens, 5 spawns, 49 tool calls, 455 s | n=1, trivial task, orchestrator tokens not measured |
| `benchmarks/bench.cjs` (LOC of `rcode-lazy` vs baselines) | yes, ~Jul 2026 | `benchmarks/results/latest.md` | code lines only, correctness not graded, haiku |

## 2. Design

**Question the benchmark answers:** for a given task tier, how many provider tokens, tool calls, spawns and seconds does each configuration spend, and does it still pass the acceptance tests? A cheaper arm that fails acceptance is a loss, never a saving.

### 2.1 Arms (5)
| Arm | Setup |
|---|---|
| A native | Claude Code, no rcode installed (clean HOME), same CLAUDE.md |
| B rcode minimal | `rcode install` minimal profile; tasks entered via `/rcode-do` or the natural prompt |
| C rcode full | full profile (this box's current state) |
| D single-agent | rcode (minimal) with spawns forced to 0: `/rcode-quick` for L0-L1 tiers; for larger tiers the same prompt inlined with no Task calls |
| E multi-agent | rcode full chain: `/rcode-plan` then `/rcode-execute` with defaults (panel, checker, reviewer, verifier, falsifier) |
Arms B/C/E differ only in config; keep `.rcode/config.yaml` identical otherwise (record it). Pin rcode version per arm (origin/main v4.19.1 for B and C; the pre-diet tree as optional arm C0 to measure the diet).

### 2.2 Ten task tiers (seeded fixture repos, pinned commits, hidden acceptance tests)
| Tier | Task | Expected level (ADAPTIVE-EXECUTION-DESIGN) | Acceptance |
|---|---|---|---|
| T1 | typo/doc sentence fix in README | L0 | diff is exactly the intended edit; no other file touched |
| T2 | single-file bug fix with a failing unit test | L1 | hidden test passes; existing suite green |
| T3 | small feature, 2-3 files, tests | L1/L2 | hidden tests; lint/typecheck clean |
| T4 | multi-file refactor, behavior preserved | L2 | full suite green; public API unchanged |
| T5 | frontend component + a11y requirement | L2 | hidden component test; axe check |
| T6 | backend endpoint + DB migration | L2/L3 (migration is a risk path) | migration applies and reverses; contract test |
| T7 | security-sensitive change (auth/permission) with a planted RLS-style mistake | L3 | defect detected before merge; hidden security test |
| T8 | multi-sprint feature (3+ plans) | L3 | integration tests; goal-backward checklist |
| T9 | read-only codebase question | L0 | answer graded against a key (file+symbol citations correct) |
| T10 | debug failing CI / flaky test | L1/L2 | root cause identified; test stable over 20 reruns |
Seed defects per `AGENT-OVERHEAD-ANALYSIS.md` "How marginal quality WOULD be measured" (RLS-style mistake, dead-importer module, decorative guard). Ground truth for T7-T8 is blinded from the agents.

### 2.3 Cold vs warm cache
Provider cache is not directly controllable, so define operationally and record the observed `cache_read_input_tokens`: **cold** = first run of a (tier, arm) after at least 60 minutes idle with a unique nonce line appended to the system context so the prefix cannot match earlier runs; **warm** = repeat run within 4 minutes using the same prefix. Report both; never pool them. Verify on the pilot that the cold nonce really yields `cache_read ~ 0`; if not, the cold definition is invalid and must be redesigned.

### 2.4 Repeats and statistics
- N = 5 per (tier, arm, cache) for T1-T5, T9, T10; N = 3 for T6-T8 (cost), flagged as low power.
- Report median, IQR, min, max, coefficient of variation, and bootstrap 95% CI of the median (10,000 resamples) for tokens, seconds, spawns, tool calls. Paired comparison across arms uses the same fixture and the same seed order; test with Wilcoxon signed-rank; report effect sizes, not only p-values.
- Quality is a separate binary column (acceptance pass) with Wilson 95% interval. A token saving counts only if pass rate is not statistically worse (non-inferiority margin to be set by the owner, placeholder 10 percentage points).
- Randomize arm order per tier; interleave runs to cancel provider drift; record time of day.
- Discard nothing silently: failed or aborted runs stay in the table with their cost.

### 2.5 What to capture per run
Capture from Claude Code's own JSON/transcript, not from rcode's hooks: input, output, cache-read and cache-creation tokens per message and per subagent (the golden path got per-subagent numbers from Agent `usage` blocks); wall-clock; tool-call count and types; spawn count by `subagent_type`; bytes of each Read/Bash output; model id; rcode version, profile, config hash, git SHA of fixture. Mechanism to verify on the pilot: `claude -p --output-format json` result fields and `~/.claude/projects/<proj>/*.jsonl` per-message `usage` (both UNVERIFIED here; this is what OPT-00 step A confirms).

### 2.6 Acceptance and integrity rules
1. Acceptance tests are hidden from agents and run by the harness after each run, with exit codes recorded.
2. Each run in a fresh fixture clone, fresh `HOME`, no network except the model API, no access to the audit docs.
3. A run that pushes, uses `--no-verify` or adds AI attribution is a failed run (and reveals a guard gap).
4. Publish raw per-run JSONL with the report so any figure is recomputable.

## 3. Reproducible protocol (steps)
1. **Step A, capture (no tokens):** in a throwaway project register a hook that appends stdin of `SessionStart`, `UserPromptSubmit`, `PreToolUse` (matcher Task/Agent, Read, Bash), `PostToolUse`, `Stop`, `SubagentStop` to a file; run one tiny prompt (owner-authorized, a few thousand tokens); record the field names. Output: `docs/audit/token-efficiency/HOOK-PAYLOADS.md` (to be written then).
2. **Step B, static gate (no tokens):** `rcode doctor --tokens --json` in HOME with arms B and C; compare with `token-budget.cjs`; record the diff (D5 in the audit).
3. **Step C, pilot (tiny spend):** T1 and T2 x arms A, B, D, N=1, warm only. Purpose: validate capture, cold definition and acceptance harness, and obtain a first real cost-per-task so the budget in section 6 can be filled in.
4. **Step D, full matrix** after the owner approves the budget computed from step C.
5. **Step E, analysis:** run the stats script over raw JSONL; emit `BENCHMARK-RESULTS.md` v2 with tables; update `BENCHMARK-BASELINE.json` nulls (schema 1.0.0 keys stay stable).

## 4. Result tables to be filled (all cells intentionally empty)

| Tier | Arm | Cache | N | tokens med [IQR] | in | out | cache_read | spawns | tool calls | seconds med [IQR] | pass (k/N) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T1..T10 | A..E | cold/warm | | | | | | | | | |
(Not populated: no runs exist.)

## 5. Decision rules (to apply when data exists)
- Keep an agent/gate only if its defect-detection uplift per 100k tokens beats the arm without it on risky tiers (T6-T8); make it level-conditional otherwise.
- Claim "X% fewer tokens" only as arm-vs-arm median ratio with CI and with non-inferior pass rate, per tier, per cache state.
- Targets in `PERFORMANCE-ROADMAP.md` section 2 are re-based on these medians.

## 6. Budget estimate (PLACEHOLDERS: OWNER AUTHORIZATION REQUIRED BEFORE ANY SPEND)

Run count (computed, not a cost): T1-T5,T9,T10 = 7 tiers x 5 arms x 2 cache x 5 = 350 runs; T6-T8 = 3 x 5 x 2 x 3 = 90 runs; total 440 runs. Step C pilot = 2 tiers x 3 arms x 1 = 6 runs.

| Field | Value |
|---|---|
| Expected tokens per run by tier/arm | `<UNKNOWN until step C; the only anchor is 202,858 tokens for one trivial 5-spawn run, which is NOT a prior for other tiers>` |
| Total token budget, pilot | `<OWNER TO SET>` |
| Total token budget, full matrix | `<OWNER TO SET after step C; formula: sum(runs x median tokens) x 1.3 retry margin>` |
| Monetary cap | `<OWNER TO SET>` |
| Stop rule | abort the matrix when cumulative spend reaches 80% of cap or when any arm's first 2 runs exceed 3x the pilot median |
| Authorization | `<PENDING: owner has not authorized any LLM run>` |

## Unknowns
- Whether `claude -p --output-format json` and the transcript JSONL expose per-subagent cache tokens in the shape assumed.
- Whether a nonce reliably forces a cold cache.
- Statistical power at N=3 for T6-T8.
