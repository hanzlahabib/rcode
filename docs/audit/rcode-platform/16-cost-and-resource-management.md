# 16 — Cost and resource management (audit section 21)

Repo: rihal-code @ fix/first-run, HEAD c017a1f7 (package.json says 4.17.0; CHANGELOG top entry is v4.17.0). Prefix SEC. Read-only; measurements below were taken by running existing read-only hook subcommands and `wc`/`du` against the tree and the installed `~/.claude` copy.

**Units caveat.** The provider does not expose token counts to rcode's code. Everything below is **bytes or characters**. Where rcode itself converts, it uses `chars / 4` (rcode/bin/lib/memory-select.cjs:18, "rough chars/4 estimate"; references/context-budget.md "1 token ~ 4 characters"). I do not convert my measurements to tokens.

Note on the "v4.19.0 token diet": the brief and an owner note mention it, but this checkout is v4.17.0 and `grep -i "diet\|4.19" CHANGELOG.md` finds nothing. Token-reduction history that **is** in the CHANGELOG: v4.x "first honest numbers" (CHANGELOG.md:1101-1118: a real golden-path trace shipping one file cost about 262,500 tokens and 7.6 minutes across 5 subagent spawns, measured from the harness not by rcode; three safe fixes), CHANGELOG.md:125 (full-file re-reads about 24K tokens per call), CHANGELOG.md:2689 (agent rules split into slim index + lazy files, "77% token reduction"), CHANGELOG.md:1339 (relevance-ranked memory injection, about 1500-token budget; pre-compact 600).

## 1. What rcode measures today

| Signal | Mechanism | Executed by | Storage | Consumer | Verdict |
|---|---|---|---|---|---|
| Per-response input/output tokens | `cost-track` Stop hook: reads `input.usage`, appends `{ts,input_tokens,output_tokens[,cache_*]}` | CODE (rcode-hooks.cjs:746-775) | `<project>/.rcode/telemetry/cost.jsonl` | `rcode-session-report` workflow Step 5a (session-report.md:80-110) sums it, else falls back to a heuristic from artifact counts | Implemented; depends on harness supplying `usage` |
| Same, second logger | `stop` hook: `cost_usd = in*3/1e6 + out*15/1e6` ("Sonnet 4.x approximation") | CODE (rcode-hooks.cjs:1154-1190) | `~/.rcode/logs/token-usage.jsonl` | none found (no reader in cli/, server/, workflows) | Duplicate, fixed rates, ignores cache tokens and model |
| Phase/plan counts, commits | `state record-execution --plan --tasks --hash` | CODE (called from execute.md:923-934, output no longer swallowed) | `.rcode/state.json` | `/rcode-stats`, dashboard | Count only; no duration, no tokens |
| Duration | none | not found | none | none | Not implemented. Duration appears only in CHANGELOG traces (measured by hand) |
| "Token cost report" in autonomous | autonomous.md:727-745 prints `Phase N ok, S sprints, R revisions` and a `/clear` offer every 3 phases | PROSE | none | none | Despite the heading it reports no tokens, only sprint/revision counts |
| LOC benchmark | `benchmarks/bench.cjs` runs `claude -p --model <m>` per variant/task/rep and counts lines | CODE | benchmarks/results | marketing | Measures output lines of one skill, not workflow cost; default model `haiku`, which the owner policy forbids |
| Model cost routing | `model-profiles.json` profiles quality / balanced / budget / inherit; `rcode-tools resolve-model <agent>`; `rcode set-profile` | CODE (config + resolver); the actual model is passed by the workflow in `Task(model=...)` | `.rcode/config.yaml` | workflows | Real cost lever, but values reference haiku/opus aliases; no per-run cost accounting |

### SEC-31 Token telemetry exists but its input is unverified, duplicated, and has one hard-coded rate card
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/rcode-hooks.cjs:746-775 (cost-track), 1154-1190 (stop); rcode/templates/settings-hooks.json (Stop event registers stop-verify, cost-track, stop); rcode/workflows/session-report.md:80-110
- Evidence: both Stop commands read `input.usage` / `input?.usage` and no-op when absent. The only evidence of the payload shape in the repo is synthetic test fixtures (`{ usage: { input_tokens: 1200, output_tokens: 340 } }`, test/cost-track-hook.test.cjs:35). My understanding of the harness's documented Stop payload (session_id, transcript_path, stop_hook_active) does not include `usage`; if so, both hooks never write. No `.rcode/telemetry/cost.jsonl` and no `~/.rcode/logs/token-usage.jsonl` exist on this machine, which has rcode installed and used extensively (ls of both returned "No such file"), consistent with the no-op reading.
- Test evidence: test/cost-track-hook.test.cjs (7 tests, synthetic payloads).
- Maturity / limitations: if usage is absent the session-report silently falls to its heuristic ("estimated"). Rates $3/$15 per million are stale-by-design and wrong for any other model. The two loggers write to different locations with different schemas.
- Architectural consequence: rcode cannot currently state what a phase cost. A transcript reader is the provider-API-free alternative (Stop payload `transcript_path` points at the JSONL session transcript, which carries per-message usage in the harness format; unverified here). Consolidate to one logger and key records by session, phase, agent.
- Confidence: medium (absence on this machine is observed; the payload claim is from external documentation, not tested)

## 2. Context-size overhead of repeated loading (measured, bytes)

### 2.1 Injected on every session / prompt (hooks)
| Item | Bytes | How measured |
|---|---|---|
| SessionStart hook output in this repo (status line + ranked memory excerpts) | **6,427** | `echo '{}' \| node rcode/bin/rcode-hooks.cjs session-start \| wc -c` |
| Budget it is capped by | 1500 "tokens" x 4 = 6,000 chars of excerpts (memory-select.cjs:17-18, 171-172); configurable `memory_inject_budget`; pre-compact uses 600 (rcode-hooks.cjs:579) | source |
| UserPromptSubmit `prompt-router` output (one nudge line) | 296 for "plan this phase and implement the feature"; empty when no intent matches | measured; dedupe file in tmpdir (rcode-hooks.cjs:1025) |
| Distillate being injected here | `project.distillate.md` 10,944 B, `stack.distillate.md` 2,865 B; the injected one is flagged "85 days stale" (threshold 30 days, memory-select.cjs:20) | `wc -c`, hook output |
| Hook latency (node spawn per event), wall clock on this WSL2 box, mean of 5 | prompt-router 122 ms, session-start 55 ms, bash-guard 35 ms, bare `node -e 0` 27 ms | `date +%s%N` loop |

Observations: the SessionStart cost is bounded and cheap relative to a 200K window; it is the **staleness** (85-day-old distillate injected as truth) and the **missing trust fence** (SEC-20) that matter more than size. `prompt-router` costs about 95 ms above node's floor on every prompt (git subprocess + table scan, rcode-hooks.cjs:929-1076).

### 2.2 Always-on metadata (skill/agent/command descriptions)
| Set | Count | Description bytes | Source |
|---|---|---|---|
| Installed `~/.claude/skills` (all) | 133 dirs | 23,832 | script over SKILL.md frontmatter |
| of which `rcode-*` | 102 | 13,028 | same |
| Installed `~/.claude/commands` | 121 | 10,703 | same |
| Installed `~/.claude/agents` | 49 | 8,532 | same |
| Source tree `rcode/skills` / `rcode/commands` / `rcode/agents` | 99 / 117 / 46 | 10,280 / 13,995 / 5,403 | same, source |
Upper bound of rcode metadata the harness may list at session start: about 13.0 + 10.7 + 8.5 = 32 KB of description text, before names, argument hints, and duplicates. In this session's skill listing, many commands appear **twice** (`add-phase` and `rcode-add-phase`, `execute`/`rcode-execute`, ...), so command skills are generated in both namespaces (cli/generate-command-skills.cjs; test/no-source-command-skill-dupes.test.cjs exists but guards source dupes). A budget test exists: test/skill-description-budget.test.cjs ("30 of 105 skills exceed the budget — top offender 449 chars", test header line 8), and agent-description-budget.

### 2.3 A typical workflow + agent prompt
| Chain | Bytes | Composition |
|---|---|---|
| `/rcode-execute` orchestrator context | **~130,774** (about 31.9K "tokens" by rcode's own chars/4, not measured by provider) | commands/execute.md 783 + workflows/execute.md 54,761 + execute-waves.md 25,049 + execute-verify-phase-goal.md 8,697 + execute-regression-gates.md 4,837 + references: output-format 14,096, auto-init-guard 6,245, git-preflight 5,547, execution-protocol 5,360, orchestrator contract 4,525, karpathy 874 |
| Per `rcode-executor` spawn, static part | ~26,266 + execute-sprint.md 41,847 + git-integration 4,283 | executor agent 1,028 + playbook 7,060 + karpathy-full 3,978 + response-style 4,918 + output-realism 3,440 + no-unauthorized-git-ops 3,447 + no-theoretical-suggestions 2,395 (sum 26,266), then the sprint workflow it must follow |
| `rcode-verifier` spawn | 2,478 + 9,869 (playbook) + rule files read on demand (rules/verifier/*) | agent + playbook; falsifier is a second spawn of the same agent |
| Repo-level files | CLAUDE.md 8,027; AGENTS.md 7,913; MEMORY_BANK.md 8,464 | wc -c; CLAUDE.md and AGENTS.md carry near-identical rules (about 8 KB each) |
| Whole shipped content | rcode/workflows 1.33 MB, skills 3.2 MB, references 714 KB, agents 460 KB | `du -sb` (not all loaded; lazy includes) |

Repeated-load pattern: every executor spawn re-reads the 26 KB static set plus the 42 KB sprint workflow, and the playbook/response-style/karpathy/no-unauthorized-git-ops files are repeated across agent types. The orchestrator carries about 131 KB for the life of `/rcode-execute`. v4.x already made includes conditional (`${INTERACTIVE_MODE === 'true' ? '@...' : ''}` at execute.md:285-290, 451, 820, 980, 1014) but `execute.md` itself is a 54.8 KB monolith with one bash/markdown contract.

### SEC-32 Context cost is dominated by workflow monoliths and per-spawn static includes, not by hooks
- Classification: Implemented but insufficiently tested (budget tests exist for descriptions and agent size; none for workflow load size)
- Path(s): rcode/workflows/execute.md (54,761 B), execute-sprint.md (41,847 B), execute-waves.md (25,049 B); rcode/agents/rcode-executor.md:7-12 (6 `@` includes); test/agent-size-budget.test.cjs, test/skill-description-budget.test.cjs
- Evidence: sizes above. Measured SessionStart injection is 6,427 B.
- Test evidence: test/agent-size-budget.test.cjs, agent-description-budget.test.cjs, skill-description-budget.test.cjs (static caps). No test caps orchestrator context for `/rcode-execute`.
- Maturity / limitations: no live measurement of how much of execute.md the model actually keeps in context after compaction.
- Architectural consequence: the highest-leverage optimisation target is the execute path (see 4).
- Confidence: high on sizes; the token interpretation is rcode's chars/4 convention only.

## 3. Budget, retry, concurrency limits: code vs prose

| Limit | Value | Where | Enforced by | Notes |
|---|---|---|---|---|
| Sprints per phase | default 4 (`workflow.max_sprints_per_phase`) | plan.md:583-614 | LLM-RUN (config read by `config-get`, comparison and options by the orchestrator LLM); in yolo auto-re-plans with "at most N" | "Token cost protection" is prose |
| Checker revision iterations | 3 (guided), 1 (yolo/autonomous), `workflow.max_checker_iterations` | plan.md:874-884 | LLM-RUN | also stall detection (`prev_issue_count`) |
| Sprint-checker malfunction guard | evidence-marker requirement | plan.md:~890-905 | LLM-RUN | blocks narrative-only checker output |
| Executor wave concurrency | none: parallel iff `PARALLELIZATION=true`; overlapping `files_modified` forces sequential | execute-waves.md:6, 36-48, 293 | LLM-RUN | no cap on agents per wave; no worktree count cap |
| Lock timeout for parallel hooks | stale lock recovery after 5 minutes | execute-waves.md:185-219 | prompt text for executors | |
| Retries | "Retry plan?" asked of the user after a failed wave; persona-refusal fallback retries once with `rcode-executor` | execute-waves.md:460; execute-sprint.md:36-40 | LLM-RUN / user | no automatic retry loop; no backoff |
| Hook crash breaker | 3 consecutive crashes disables advisory hook for the session; never for bash-guard, pre-tool-use, pre-edit, pre-workflow | rcode-hooks.cjs:1250-1305 | **CODE** | state in tmpdir keyed by parent PID |
| Orchestrator request body cap | 1 MB | server/orchestrator.js:406-427 | **CODE** | tested |
| Orchestrator history | 200 runs | server/orchestrator.js:241-270 | **CODE** | |
| Orchestrator concurrent sessions | not found | server/orchestrator.js | none | `sessions` map unbounded by grep; single-user tool |
| Port scan | 20 attempts | orchestrator.js:894-910, dashboard.js:215-225 | **CODE** | |
| Autonomous run budget | none. `/rcode-autonomous` has `--from/--to` only; CHANGELOG.md:2514 "with token/phase budget" and 2708 "Token budgeting ... advisory (soft limit, not hard)" | workflows/autonomous.md | PROSE | no wall-clock, token, spend, or iteration ceiling in code |
| Context budget tiers | PEAK/GOOD/DEGRADING/POOR at 0-30/30-60/60-80/80%+ | references/context-budget.md; read via `config-get context_window` (execute.md:361, default 200000) | PROSE | needs "percent used", which the model cannot read; key `context_window` is not in default config (grep of config.yaml/templates empty) and the reference names it `context_window_tokens`, a name mismatch, so the 1M-class branch (execute.md:368) fires only for users who hand-set it |
| Compaction nudges | `compact-nudge` after 50 Edit/Write calls (`RCODE_NUDGE_THRESHOLD`) | rcode-hooks.cjs:1077-1125 | **CODE** (advisory text) | |
| Large-file read warning | stderr warning before big planning-file reads | rcode-hooks.cjs:1128-1150 (`pre-tool-use`, not in the installed settings template) | CODE, not wired by default | template matchers: Edit|Write, SlashCommand, Bash |

### SEC-33 Cost controls are prompt-level with no ceiling on autonomous runs
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/plan.md:583-614, 874-905; rcode/workflows/autonomous.md:727-745; rcode/workflows/execute-waves.md:6-48; references/context-budget.md; CHANGELOG.md:2708
- Evidence: see table; all numeric limits except the hook breaker and orchestrator caps are bash snippets or sentences executed/obeyed by the LLM.
- Test evidence: test/workflow-config-audit.test.cjs checks config keys referenced by workflows exist (not read in full); none tests the limits.
- Maturity / limitations: defaults are conservative (4 sprints, 1 revision in yolo). Nothing stops `/rcode-autonomous` from spawning planner+checker+executors+verifier+falsifier+reviewer for every remaining phase.
- Architectural consequence: an unattended run has no spend or time kill-switch. Provide a code-level run budget (max phases, max wall-clock, max spawns, max bytes of agent output) checked by `rcode-tools` before each Task dispatch, persisted in state.json so it survives `/clear`.
- Confidence: high

### SEC-34 `context_window` / `context_window_tokens` mismatch
- Classification: Partially implemented
- Path(s): rcode/workflows/execute.md:361-368; rcode/references/context-budget.md:10-14; rcode/config.yaml (key absent)
- Evidence: execute.md reads `context_window` with default 200000; context-budget.md documents `context_window_tokens`. A user following the reference sets a key nothing reads.
- Test evidence: none found
- Maturity / limitations: the richer-context branch (CONTEXT/RESEARCH/prior VERIFICATION in verifier prompt) is dead for 1M models unless the right key is set by hand.
- Architectural consequence: small, cheap fix; also an example of config drift between prose and code (test/workflow-config-audit.test.cjs exists for this class).
- Confidence: high

## 4. What can be optimised without provider APIs

Ordered by estimated byte reduction per effort; all verifiable with `wc -c`.
1. **Split execute.md (54,761 B) along its conditional steps** (verify/regression/notify/gap-closure already partly split): load `run_verify_commands`, `code_review_gate`, `uat_gate` only when reached. Target below 30 KB resident at launch. Add a test capping resident bytes per command (pattern exists in test/agent-size-budget.test.cjs).
2. **De-duplicate static includes across agents.** `response-style` (4,918), `karpathy-guidelines-full` (3,978), `output-realism` (3,440), `no-unauthorized-git-ops` (3,447) are repeated per spawn. Replace with a single 1 KB "agent contract" plus on-demand reads (the repo already did this for 7 audit agents: karpathy summary 874 B vs full 3,978 B).
3. **Collapse command/skill duplicate registration** (`X` and `rcode-X`) in the always-on list: roughly 10.7 KB of command descriptions plus the generated duplicates. Keep the hyphen namespace only (owner rule in the project notes).
4. **Distillate staleness**: refuse to inject a distillate older than the 30-day threshold, or inject the live source chunk instead (memory-select.cjs:244-256 already detects it and only warns).
5. **Mechanise L1-L3 verification** (SEC-04): a `verify artifacts|key-links` implementation replaces the largest LLM grep/read loop in verify-phase.md (21,370 B workflow + verifier playbook 9,869 B) with a deterministic JSON result.
6. **Scope `stop-verify`**: it falls back to `git diff --name-only` for the whole dirty tree (rcode-hooks.cjs:654), spawning `node --check` for each changed file every Stop; scope to files changed since the last Stop (it already de-duplicates identical failure sets, 726-736).
7. **Cache per-event work**: `prompt-router` costs about 95 ms above node floor per prompt; the intent table is 5,300 B JSON (rcode/data/intent-table.json) parsed on every invocation.
8. **Single usage logger** keyed by session (SEC-31), reading the transcript file named in the Stop payload if `usage` is absent, to give measured per-phase cost with no provider API.
9. **Prompt caching alignment** (provider feature, outside rcode): keep static agent includes byte-identical and at the front of each spawn prompt so provider-side caching can apply; today `response_language` and `${VERIFIER_SKILLS}` text are interleaved (execute-verify-phase-goal.md:14-40). Whether this helps depends on harness behaviour (Unknown).

## Unknowns
- Whether real Stop payloads include `usage` (see SEC-31); needs a live capture of a hook payload.
- Actual provider token counts for any chain above; only bytes were measured.
- How much of a loaded workflow remains in context after compaction.
- Whether the harness lists all 32 KB of descriptions at session start or lazily; the duplicate-listing observation comes from this session's skill list, not from the install code.
- test/workflow-config-audit.test.cjs and test/agent-behavior-eval.test.cjs not read in full.
- `rcode-session-report` heuristic accuracy not evaluated.
