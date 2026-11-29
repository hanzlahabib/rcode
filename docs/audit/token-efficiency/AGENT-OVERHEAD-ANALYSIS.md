# Agent overhead analysis (PREFIX LAT)

Scope: static analysis of subagent (Task/Agent) spawns in 8 flows. Source tree = working tree (v4.17.0 + 13 commits, HEAD c017a1f7). Where origin/main (219ae600, v4.19.1) differs, each finding says ADDRESSED / PARTIAL / OPEN there (read via `git show`/`git archive` into the scratchpad; repo untouched).
Conventions: B = bytes (measured with `wc -c`). "tok" = B/4, an ESTIMATE. Spawn counts are DERIVED FROM PROSE (what a workflow instructs the LLM to spawn); no code enforces them, no LLM was run, nothing here is a runtime measurement.

## Hard limit stated up front
Marginal quality of any agent cannot be measured by static analysis or by the existing repo data. "Necessary vs eliminable" below is a judgment from what the agent is told to do, what it duplicates, and what the repo's own audits recorded. Section "How to measure it" gives the experiment that would settle it.

## Spawn topology per flow (HEAD; origin/main topology identical, step files only relocate the text)

| Flow | Min | Typical (default config) | Max (static) | Which agents | Source |
|---|---|---|---|---|---|
| /rcode-quick | 0 | 0 | 0 (bulk input hands off via `Skill`, not Task) | none, inline | workflows/quick.md:92-100 (execute_inline), guardrail "NEVER spawn" |
| /rcode-plan | 1 (planner; `--tier trivial/small` skips research+verify, `--no-panel`) | 4-6: planner, panel waleed+fatima (+0-2 domain), checker; researcher only if `research_by_default` (default `false`, bin/rcode-tools.cjs:604) | ~11 per planning pass (researcher 1, planner 1, panel 4, checker 1, revision loop 2 planners + 2 checkers); "Adjust approach" re-enters step 8 up to 2x (plan.md:~930) so theoretical ~33 | rcode-phase-researcher, rcode-planner, rcode-waleed, rcode-fatima, domain persona(s), rcode-sprint-checker | plan.md:675-795 (panel), 796-845 (checker), 872-985 (loop); plan-spawn-planner.md:375; plan-research-validation.md:117 |
| /rcode-execute | executors only (1/sprint) | executors (N sprints) + 1 reviewer + 1 verifier + 1 falsifier = N+3 | N + 3 (+ checker-style retries on failure) | rcode-executor (or owner persona/classified type), rcode-reviewer, rcode-verifier x2 | execute-waves.md:132; execute.md:699-723 (code_review_gate required=true); execute-verify-phase-goal.md:15,73 |
| /rcode-council | 1 (panel scorer allows minPanel=1) | 3 (R1) + 0 (R2 skipped for concrete technical Qs) | 4-5 R1 + same R2 = up to 8-10 | sadiq/waleed/fatima/... | council.md:297-418; bin/lib/council-panel.cjs:32-37 |
| /rcode-autonomous | per phase: plan chain + execute chain | per phase ~ (4-6) + (N+3) + review; x remaining phases | unbounded by phases; `INTERACTIVE` wraps plan/execute in a `Task(rcode-planner/executor)` that itself runs the full skill (nested spawns) | all of the above via `Skill()` | autonomous.md:424-537 (HEAD); step 04-phase-plan-execute.md on origin/main |
| /rcode-code-review | 1 | 1 | 1 | rcode-reviewer | code-review.md:391 |
| /rcode-verify-phase | 1 (falsifier, only if status=passed) | 1 | 1 (verification itself runs inline in the orchestrator) | rcode-verifier (falsifier prompt) | verify-phase.md:383-395 -> execute-verify-phase-goal.md:73 |
| /rcode-new-project | 1 (roadmapper, research skipped/auto) | 7 (4 researchers + synthesizer + roadmapper) | 9 + roadmap revisions (guided mode adds Waleed+Fatima review) | rcode-project-researcher x4, rcode-research-synthesizer, rcode-roadmapper, waleed, fatima | new-project-research.md:59-294; new-project-roadmap.md:178-310 |

### LAT-01 Spawn counts are prompt-only, not enforced by code
- Classification: Documentation or prompt only
- Path(s): workflows/plan.md:100,414 (only plan.md says "SPRINT.md with no planner Task() is a malfunction"); workflows/execute-waves.md:74-95
- Evidence: every `Task(...)` above is prose; the sole code-side helper is `classify-plan` (bin/rcode-tools.cjs:2265, 3861) which only picks the executor `subagent_type`.
- Test evidence: test/ has classify-plan coverage (not re-run); none found for spawn counts.
- Maturity / limitations: cost is whatever the LLM decides to do, within prose bounds; no budget gate (see DETERMINISTIC-CANDIDATES LAT-31).
- Architectural consequence: tokens/latency cannot be bounded or predicted from the workflow alone.
- Confidence: high (min/typical/max are derived, label as static)
- origin/main: OPEN (same prose).

## Per-spawn prompt weight (measured bytes; tok estimate)

Agent files are slim, but each `@`-include is pulled in (resolved by me against rcode/references; whether Claude Code expands `@` inside an agent body at spawn is UNVERIFIED, so these are upper bounds).

| Agent | file | + @includes | total B | ~tok | origin/main total B |
|---|---|---|---|---|---|
| rcode-executor | 1,028 | 23,741 | 24,769 | 6.2k | 19,860 |
| rcode-planner | 2,523 | 29,876 | 32,399 | 8.1k | 29,509 |
| rcode-sprint-checker | 1,523 | 15,522 | 17,045 | 4.3k | 16,104 |
| rcode-verifier | 2,478 | 15,923 | 18,401 | 4.6k | 18,565 |
| rcode-code-reviewer (spawned as rcode-reviewer) | 2,848 | 11,120 | 13,968 | 3.5k | renamed (not re-measured) |
| rcode-waleed | 1,257 | 20,362 | 21,619 | 5.4k | 19,264 |
| rcode-fatima | 827 | 17,259 | 18,086 | 4.5k | 15,913 |
| rcode-phase-researcher | 5,739 | 11,180 | 16,919 | 4.2k | 15,443 |
| rcode-project-researcher | 8,263 | 13,260 | 21,523 | 5.4k | n/m |
| rcode-roadmapper | 3,604 | 22,308 | 25,912 | 6.5k | n/m |

### LAT-02 Each spawn pays 14-32 KB of includes before its task
- Classification: Partially implemented
- Path(s): rcode/agents/rcode-executor.md:8-13, rcode-planner.md, rcode-sprint-checker.md (includes: response-style, karpathy-guidelines-full, output-realism, no-unauthorized-git-ops, playbooks)
- Evidence: sums above. origin/main introduced `rcode/references/agent-core.md` (2,857 B) replacing response-style+karpathy includes (CHANGELOG v4.19.0 "about 1.2k tokens per spawn"): measured effect on my sums is -0.9 to -4.9 KB per agent (executor -4.9 KB, planner -2.9 KB, waleed -2.4 KB). Matches the claim in direction; "2.5k tokens for planner/executor" is not reproduced (I get ~0.7-1.2k tokens).
- Test evidence: test/agent-size-budget.test.cjs (caps agent FILE lines, not post-include size).
- Maturity / limitations: size gate ignores includes, so the real per-spawn weight is not gated.
- Architectural consequence: the cost of a 6-spawn plan chain is ~100 KB (~25k tok est) of static instructions alone.
- Confidence: medium (include expansion semantics unverified)
- origin/main: PARTIAL.

### LAT-03 Executor prompt inlines the 41.8 KB execute-sprint.md
- Classification: Partially implemented
- Path(s): workflows/execute-waves.md:222 (`@.rcode/workflows/execute-sprint.md`), execute-sprint.md (41,847 B), tdd.md 7,902, summary.md 2,179; checkpoints.md 30,868 conditional (execute-waves.md:225)
- Evidence: per executor spawn static text ~ 24,769 + 41,847 + 7,902 + 2,179 = 76.7 KB (~19k tok est), then `<files_to_read>` PROJECT.md, STATE.md, CLAUDE.md, plan (execute-waves.md:229-242). AUDIT-token-cost.md (2026-07-29) Finding 1 flagged the older equivalent (execute.md 1,062 lines embedded in every SPRINT.md).
- Test evidence: none found for the size.
- Architectural consequence: the dominant per-sprint overhead; N sprints pay it N times.
- Confidence: high on bytes, medium on "inlined" (depends on @ semantics)
- origin/main: OPEN (execute-waves.md still includes execute-sprint.md at the same size, 41,847 B at v4.19.0).

## Orchestrator-side text (read by the main session, not a spawn)
HEAD /rcode-plan: plan.md 62,943 + auto-init-guard 6,245 + output-format 14,096 + karpathy 874 + plan-effort-tier 9,873 + plan-research-validation 13,681 + plan-spawn-planner 20,966 = 128.7 KB (~32k tok est; UI phases add ui-brand 9,974; thinking partner adds 3,775). This matches the golden-path "~30,000 tok" estimate. origin/main: shim 3,009 B + step files 66,328 B = 69,337 B (~17.3k tok est) for the whole workflow, i.e. read lazily but NOT smaller. Same for execute 59.8 KB (~15k), autonomous 45.3 KB (~11.3k), new-project 43.9 KB (~11k), discuss-phase 48.3 KB (~12k).

### LAT-04 v4.19 "15.3k -> 0.9k for /rcode-plan" is a deferral, not a reduction
- Classification: Implemented but insufficiently tested (the gate works; the headline is misleading)
- Path(s): scripts/token-budget.cjs (origin/main) `directTokens()`: command file + one level of `@.rcode/...md` includes, chars/4; thresholds plan 1070, execute 870 (header: "nested includes are an unverified upper bound and are not counted"); CHANGELOG v4.19.0 table "Measured with scripts/token-budget.cjs".
- Evidence: after the split the command inlines only a 3 KB shim; the 66 KB of step files are read one at a time at runtime. The CHANGELOG itself says "a run that goes through every step still reads most of the same text". My measurement: full plan text on origin/main = 69,337 B vs 62,943 B + its required reading at HEAD. Also excludes agent spawns (LAT-02/03) and tool outputs.
- Test evidence: test/token-budget.test.cjs (cross-checks source vs a real install).
- Maturity / limitations: real saving exists only for branches that skip steps (e.g. early exits, `--skip-*`), and for the fixed per-turn listing (19.0k -> 2.1k minimal, a genuine measured-by-estimator reduction of always-on text). Not an end-to-end LLM measurement.
- Architectural consequence: do not quote 15.3k->0.9k as run cost; quote the fixed-listing delta and "deferred".
- Confidence: high

## Redundancy and necessity, per agent invocation (JUDGMENT, not measured)

### LAT-05 Plan chain: planner + panel + checker + revision
- Classification: Documentation or prompt only
- Path(s): plan.md:675-795, 796-985; plan-effort-tier.md (post-plan gate); .planning/audits/AUDIT-token-cost.md Finding 5 (phase 44: the checker re-grepped the exact line ranges the planner had cited)
- Evidence / verdict:
  - planner: NECESSARY (prose forbids hand-written SPRINT.md, plan.md:100).
  - panel waleed+fatima: ELIMINABLE for routine/single-sprint/doc phases (they read the same SPRINT.md/CONTEXT.md/ROADMAP as the checker and the planner); standing seats are mandatory and non-skippable in yolo (plan.md:686-690). Value case: plan.md:675-690 records 4 real defects found in one project; no rate is measured here.
  - checker: PARTIALLY OVERLAPPING with the panel (goal coverage vs design/guards). Panel and checker are independent and run sequentially (LAT-19).
  - researcher: off by default; necessary only for unfamiliar tech.
  - revision loop: mode cap 1 in yolo/autonomous, 3 guided (plan.md:874-885) - a real cost bound.
  Effort-tier gate (plan-effort-tier.md) auto-skips verify for single clean sprints and research without risk keywords: partial mitigation, present at HEAD and origin/main.
- Test evidence: none for cost behavior.
- Architectural consequence: routine phases pay ~4-6 spawns (~100 KB static + their reads) where 1-2 may suffice.
- Confidence: medium
- origin/main: OPEN (topology unchanged).

### LAT-06 Execute verification chain: reviewer + verifier + falsifier
- Classification: Documentation or prompt only
- Path(s): execute.md:677-780 (required, config-skippable via `workflow.code_review_enabled`), execute-verify-phase-goal.md:15-135 (verifier unconditional; falsifier mandatory on `passed`, gets no summaries)
- Evidence: golden path measured 115,090 tokens for executor+reviewer+verifier to ship one file (AUDIT-golden-path.md). The falsifier is a 4th agent on top.
- Verdict: reviewer NECESSARY for risky/security phases, ELIMINABLE for docs-only; verifier NECESSARY as the only goal-vs-code check; falsifier is the design answer to self-certification and is defensible, but spawned even when the verifier's evidence is trivial. The falsifier reads only SPRINT + code, so it duplicates the exploration of reviewer and verifier by construction.
- Confidence: medium
- origin/main: OPEN.

### LAT-07 /rcode-autonomous multiplies the per-phase chain and nests agents
- Classification: Documentation or prompt only
- Path(s): autonomous.md:424-537, 601-608; plan.md:1214 (says Skill() is used "to avoid nested Task sessions ... runtime freezes") versus autonomous.md:464-491 (`INTERACTIVE`: Task(rcode-planner) whose prompt runs `Skill(rcode-plan)`, which spawns planner/panel/checker inside it)
- Evidence: contradiction between the two files. Also autonomous.md:517: `config | grep -oE '"code_review"...' || echo "false"`; `rcode-tools config` with no subcommand exits 1 with empty stdout (measured: exit 1, stderr 38 B), so the gate evaluates to "false" and code review is silently skipped in autonomous runs (medium confidence; other config shape not checked).
- Confidence: medium
- origin/main: not re-checked beyond topology (step 04 still has 2 `subagent_type`).

### LAT-08 Council fan-out: spec says 3-5, code says 1-4, Round 2 conditional
- Classification: Partially implemented
- Path(s): council.md:86 ("spawns 3-5"), 297-418; bin/lib/council-panel.cjs:32-37 (maxPanel 3 technical, 4 strategic, min 1), 543-554
- Evidence: Round 1 passes the observed-context block (5-8 lines; research file verbatim for market/discovery/greenfield, council.md:229-262) to each panelist; Round 2 (skipped unless disagreement/dependency/strategic/--debate/hedge, council.md:381-418) passes ALL Round-1 answers to each panelist (N x N text) and requires deltas only (6-12 lines). Static agent cost 3 x ~15-22 KB = 45-65 KB (~11-16k tok est) per round; Round 2 pays it again. Orchestrator step 2 does `cat .rcode/state.json` (council.md:203): 75,358 B (~18.8k tok est) in THIS repo, in the orchestrator only.
- Verdict: R1 NECESSARY by definition; R2 eliminable for concrete questions (already default-skipped); redundant seats were already pruned by the scorer ("seat only when you can name the reason").
- Test evidence: test/ has council-panel tests (not re-run).
- Confidence: high on bounds, medium on cost
- origin/main: council.md:203 `cat .rcode/state.json` OPEN.

### LAT-09 /rcode-new-project research fan-out
- Classification: Documentation or prompt only
- Path(s): new-project-research.md:59-294; new-project-roadmap.md:178-310 (guided mode only, skipped in yolo per its own text); duplicate/alternate files new-project-research-decision.md (5 `subagent_type`) and new-project-create-roadmap.md (2) - which is live: unable to verify
- Evidence: 4 parallel project-researchers (each 21.5 KB static + open-ended WebSearch) answer stack/features/architecture/pitfalls for one domain, then a synthesizer re-reads their four outputs. The researchers' scopes are disjoint by prompt but all start from the same `project_path`.
- Verdict: researchers ELIMINABLE for a well-known stack (one researcher or none); synthesizer eliminable if <=2 researchers; roadmapper NECESSARY; Waleed+Fatima roadmap review ELIMINABLE for routine projects.
- Confidence: medium

### LAT-10 Report/output verbosity requirements
- Classification: Partially implemented
- Path(s): templates (B): sprint.md 2,353; summary.md 2,179; verification-report.md 2,264; RESEARCH.md 2,349; VALIDATION.md 1,542 (all small); references/output-format.md 14,096 (banners/stage names); references/response-style.md 4,918; plan-spawn-planner.md quality_gate (20 checklist items, ~lines 330-360 at HEAD); panel contract returns exactly "NO BLOCKING ISSUES" (plan.md:740-765); council Round 2 "deltas only, 6-12 lines".
- Evidence: templates themselves are not the bloat. Bloat is (a) the planner's per-task mandatory fields (`<read_first>`, `<files>`, `<evidence>`, `<verify>`, `<done>`, `<interfaces>`, concrete `<action>`), which produced a 549-line SPRINT.md for a 6-task doc fix (AUDIT-token-cost.md reference case), and (b) banners/TaskCreate lists in every workflow (plan.md:6-35).
- Verdict: tight contracts exist for panel/council; no length cap on SPRINT.md or REVIEW.md bodies.
- Confidence: medium
- origin/main: OPEN.

### LAT-11 /rcode-quick: zero spawns, still 29.8 KB of instructions
- Classification: Fully implemented and tested (behavior); cost OPEN
- Path(s): workflows/quick.md (10,652 B) + required_reading verb-dictionary.md 13,589 + git-preflight.md 5,547 + command 303 = 30.1 KB (~7.5k tok est). origin/main gate: quick direct threshold 3,150 tok (token-budget.cjs).
- Evidence: contradicts the "trivial tier" promise only mildly: it is the cheapest flow (0 spawns). Adjacent: quick.md commit step uses `git add -A` (quick.md "commit" step) against this repo's own AGENTS.md rule (noted, out of scope).
- Confidence: high

## What prior work actually measured (git log + files read)

### LAT-12 Inventory of measurement evidence
- Classification: Implemented but insufficiently tested
- Path(s): see table
- Evidence:

| Artifact | Date | What it measured | Method | Limits |
|---|---|---|---|---|
| benchmarks/bench.cjs, benchmarks/results/latest.md | ~Jul 2026 | code-only LOC of `rcode-lazy` skill vs baselines (haiku, 5 tasks x 2 reps) | `claude -p` runs | correctness NOT graded (stated in file); nothing about orchestration cost |
| benchmarks/facts.cjs, results/facts.md | v4.17.0 | counts, test pass (610 total, 576 pass, 34 failing in recorded run), local CLI latency (version 51.1 ms, classify-question 54.1 ms best-of-7) | deterministic scripts | no LLM, no tokens |
| .planning/audits/AUDIT-golden-path.md | 2026-08-08 | HARD: 5 real subagent spawns, 202,858 tokens, 49 tool calls, 455 s for init->add-phase->plan->execute of one 1-paragraph file; planner+checker 87,768; executor+reviewer+verifier 115,090. SOFT: orchestrator side ~10 tok/line | live trace using Agent `usage` blocks | single run, trivial task, n=1; orchestrator cost estimated; file now deleted scratch project |
| .planning/audits/AUDIT-token-cost.md | 2026-07-29 | static agent-hop analysis; cites "550k tokens/175 tool calls" for phase 44 | file reads + git log | the 550k figure's source is not in the file ("observed"); WF-token-cost.md cites AUDIT-token-cost as confirmation: circular, UNVERIFIED |
| .planning/audits/WF-token-cost.md | 2026-09-16 | "400-600k tokens per phase" | heuristic chars/4 | not measured |
| CHANGELOG v4.19.0 / v4.19.1 + scripts/token-budget.cjs | 2026-10-06/16 | fixed per-turn listing (descriptions) and command+1-level include; 4.19.1: isolated-HOME install 2,113 vs 8,318 tokens | chars/4 estimator, CI gate | no LLM, nested includes excluded, no spawns/tool output (LAT-04) |
| rcode cost-track hook | n/a | would log per-response usage | hook | no cost.jsonl exists on this box (see LAT-16 in LATENCY-PROFILE) |
| ~/.claude.json project entry (host-written) | last session | cost 0.6098 USD, in/out tokens, cache read 359,036, cache create 140,610 (one session, not rcode-attributable) | Claude Code itself | single session |

- Confidence: high on what exists. NO measurement of quality-per-agent or of marginal value of any spawn exists anywhere in the repo.

## How marginal quality WOULD be measured (not run)
1. Fix a task set (~20 tasks across doc fix, small feature, security-sensitive change, multi-sprint) on seeded repos with hidden tests and injected defects (planted RLS-style mistakes, dead-importer modules, decorative guards - the exact classes plan.md:675-690 cites).
2. Arms: full pipeline; minus panel; minus checker; minus falsifier; minus reviewer; single-agent inline (`/rcode-quick` style). >=5 runs per task per arm (LLM variance).
3. Record tokens per spawn from the transcript `usage` blocks (not chars/4), wall-clock, tool calls.
4. Quality: hidden-test pass rate, seeded-defect detection rate per agent (did the panel/checker/falsifier flag it before execution), post-hoc blind review by a different model plus human spot check.
5. Decision rule: keep an agent only if its defect-detection uplift per 100k tokens beats the arm without it on the risky tasks; make it tier-conditional otherwise.

## Unknowns
- Whether Claude Code expands `@` includes inside subagent definitions (all include sizes are upper bounds).
- Real spawn counts and tokens per flow (no usage telemetry; no LLM runs permitted).
- Which of new-project-research-decision.md / new-project-roadmap.md vs create-roadmap.md is live.
- Provenance of the 550k/175-call figure.
- Default of `code_review` config in real installs (LAT-07).
