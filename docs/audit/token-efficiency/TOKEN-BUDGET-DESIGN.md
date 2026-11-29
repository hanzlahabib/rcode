# Token budget design (PROPOSED)

Date 2026-11-27. Purpose: bound and explain rcode spend per run without silently degrading quality. Nothing here is implemented; today there is no budget gate in code (LAT-31, SEC-33): spawn counts, revision caps and the "token cost protection" in `plan.md:583-614` are prose obeyed by the LLM, and `/rcode-autonomous` has no spend, time or iteration ceiling.

## 1. Prerequisite: the existing telemetry appears dead; verify before building

| Hook | Reads | Writes | Evidence it works |
|---|---|---|---|
| `cost-track` (`rcode-hooks.cjs:746-775`) | `input.usage` | `.rcode/telemetry/cost.jsonl` | none: file absent on this box (verified), hook not registered in `.claude/settings.json` or `~/.claude/settings.json` (TOK-10), only a synthetic test fixture (`test/cost-track-hook.test.cjs:35`) |
| `stop` (`:1154-1190`) | `input.usage`, `input.response` | `~/.rcode/logs/token-usage.jsonl`, with `cost_usd = in*3/1e6 + out*15/1e6` | none: file absent (verified); fixed rates, ignores cache tokens and model; no reader |
| `post-commit` (`:231-247`) | `tool_input.output` | warnings | PostToolUse likely carries `tool_response`, so it may return early (LAT-41) |
| `session-report.md:80-110` | the cost.jsonl above | report | silently falls back to a heuristic when absent |
Hypothesis (UNVERIFIED): Claude Code Stop payloads carry `session_id`, `transcript_path`, `stop_hook_active` and not `usage`. If true, both loggers are no-ops in production and three of the five Stop-chain/PostToolUse processes do nothing.

**Step 0, required before any budget code (OPT-00 step A):** register a throwaway capture hook for `SessionStart`, `UserPromptSubmit`, `PreToolUse` (Task/Agent, Read, Bash), `PostToolUse`, `Stop`, `SubagentStop`; run one tiny owner-authorized prompt; record the real field names and whether (a) the Task/Agent tool_response includes `usage` (the golden-path run obtained per-subagent usage from Agent `usage` blocks, so some surface has it), (b) `transcript_path` JSONL carries per-message `usage` including cache tokens, (c) PreToolUse on the Task tool can exit 2 to deny, (d) hook stderr reaches the model. Every design decision below that depends on these is marked **[V]**.

## 2. Data model: measured vs estimated are never mixed

One record per event in `.rcode/telemetry/run-<run_id>.jsonl` (replaces both loggers):
```
{ "ts": "...", "run_id": "...", "level": "L2", "mode": "auto",
  "kind": "turn|spawn|tool_output|static_preload",
  "agent": "rcode-executor|null", "phase": "N", "plan": "N-M",
  "tokens": { "input": 0, "output": 0, "cache_read": 0, "cache_creation": 0 },
  "source": "measured|estimated",
  "estimator": "transcript_usage|chars_div_4|null",
  "bytes": 0, "wall_ms": 0 }
```
Rules: (1) `source: "measured"` only when the numbers come from provider usage (transcript or Task result **[V]**). (2) `estimated` rows use `cli/lib/token-estimate.cjs` chars/4 (exists on origin/main) and always carry `estimator`. (3) Rollups print the measured fraction: "412k tokens, 88% measured". (4) A run with 0% measured never prints a dollar figure; it prints "estimate only". (5) Prices come from a small versioned rate table keyed by model id with an `as_of` date; unknown model means no cost, not Sonnet's rate (fixes the hard-coded $3/$15). (6) Schema is versioned (`schema_version`), keyed by session, phase, plan and agent (SEC-31 recommendation).

## 3. Pre-spawn estimates (cheap, deterministic)
`rcode-tools spawn-cost <agent> [--plan id]` returns an ESTIMATE of static input for a spawn: agent file bytes plus resolved `@` includes (upper bound; include expansion UNVERIFIED) plus `files_to_read` sizes, divided by 4. Measured byte inputs already exist (executor 79-86 KB, planner 29.5-35 KB, sprint-checker 16-19 KB, waleed/fatima 16-22 KB each). This lets `route` show "this plan will pre-pay about X tok est before any code is read" without any LLM or provider call.

## 4. Budget configuration
`.rcode/config.yaml`:
```
budget:
  enabled: true
  per_level:                       # defaults are PLACEHOLDERS until the baseline exists
    L0: { max_spawns: 0, max_wall_s: null, max_tokens_est: null }
    L1: { max_spawns: 1, ... }
    L2: { max_spawns: null, ... }
    L3: { max_spawns: null, ... }
  warn_at: 0.7
  stop_optional_at: 0.9
```
Null means "no limit but still recorded". Defaults are filled from the OPT-00 pilot medians, not guessed. A `--budget` flag overrides per run. Budget state persists in the run file so it survives `/clear` and compaction (the autonomous workflow already needs `state sync --from-disk` because prose state is forgotten, `autonomous.md:505-520`).

## 5. Behavior near and over budget

Spend is classified before any limit applies:
- **REQUIRED** spend: the gates the level demands (L2: planner, checker, executors, verifier; L3: adds panel, reviewer, falsifier), every security gate, all deterministic hooks. Never dropped by a budget.
- **OPTIONAL** spend: researcher, panel at L1-L2, Council Round 2, revision loops beyond the cap, extra context packs, thinking-partner steps.

| Threshold | Behavior |
|---|---|
| below `warn_at` | silent except the rollup line in banners (one line, measured fraction shown) |
| at `warn_at` (70%) | one visible line: "70% of budget used (measured 80%); optional steps will be skipped at 90%" |
| at `stop_optional_at` (90%) | stop launching OPTIONAL spawns; say which were skipped; continue required steps |
| projected to exceed with REQUIRED work remaining | pause at the next safe boundary (between waves/tasks, after commits), write HANDOFF, and ask the human: raise budget / continue required gates only / abort. In unattended AUTO the run pauses and exits cleanly; it does not decide for the human |
| over budget | no new spawns of any kind; finish the in-flight task to a committed, recoverable state; never leave a half-written wave |
| user chooses "continue" over budget | allowed, recorded as `budget_override` with the amount, in the run file and in VERIFICATION |

### 5.1 No silent quality degradation (hard rules)
1. A budget can only skip OPTIONAL spend. It can never skip a REQUIRED gate, shorten a verifier prompt, reduce falsifier independence, change the model to a cheaper one, or truncate reviewer input without a human decision.
2. Anything skipped is listed in the final report and in VERIFICATION as `skipped_for_budget: [...]`; a phase with required gates unrun cannot be marked complete (this needs the completion check in code that SEC-02 says is missing).
3. Model downgrades (balanced/budget profile) are a config decision, not a budget reaction; and note `resolve-model` quality lookups are currently dead (RAES-24), so do not assume a model lever exists.
4. Compression of tool output applies to successes only; failing output, exit codes, stderr tails and critical/high findings stay verbatim with an artifact path (TOOL-OUTPUT-AUDIT rule).
5. Budget logic is code (`rcode-tools budget ...`), not prose, so it cannot be argued away by the model.

## 6. Enforcement points (strength order; see ADAPTIVE-EXECUTION-DESIGN section 5.1)
1. `route` returns `caps` and `budget_ref` (prose-obeyed).
2. `budget spend|check` called by workflows before each Task (soft).
3. PreToolUse hook on Task/Agent reads the run file and denies OPTIONAL spawns over cap **[V]**; REQUIRED spawns pass.
4. Stop/SubagentStop hook appends measured usage from the transcript **[V]**, so the counter reflects reality rather than the model's memory.

## 7. Reporting
`rcode doctor --tokens` (exists on origin/main, not run here) stays the fixed-overhead report; add `rcode-tools budget report <run>`: per kind and per agent, measured vs estimated, top 5 spends, skipped optional steps, overrides. Replaces the "token cost report" in `autonomous.md:727-745` that prints only sprint/revision counts.

## 8. Acceptance tests (PROPOSED)
- Property: for any budget, the set of REQUIRED gates executed equals the level's gate set (budget never removes one).
- Synthetic usage rows prove measured/estimated labelling and the 0%-measured no-dollar rule.
- Kill test: run file is deleted mid-run, workflow degrades to prose caps and warns, never crashes.
- Live-payload contract test using the real captured payloads from step 0 (replacing the synthetic fixture).

## Unknowns
- Whether `usage` is available in any hook payload; whether the transcript carries cache tokens per subagent.
- Whether a PreToolUse deny on Task is supported and visible to the model.
- Sensible default numbers (none exist; baseline pending OPT-00 and owner authorization).
- How budget interacts with prompt caching (cost per token differs for cache reads; the schema stores them separately for that reason).
