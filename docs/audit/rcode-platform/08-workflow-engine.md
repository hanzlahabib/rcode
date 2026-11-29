# 08 - Workflow engine audit (PREFIX RAES, findings RAES-50..RAES-63)

## Verdict

rcode's 131 workflows (`rcode/workflows/*.md`, 5.2k lines for the execute/autonomous/resume family alone) are **prompts**: XML-tagged markdown (`<step name=...>`, `<purpose>`, inline bash and pseudocode) that the current LLM session reads and interprets. They are *static sequences with LLM-evaluated conditionals*, not state machines. The only executable layer is a library of **deterministic helper subcommands** (`rcode-tools.cjs`, 4275 lines, plus `rcode/bin/lib/*.cjs`) that the prompts call to fetch facts or mutate state (`init <workflow>`, `phase-plan-index`, `classify-plan`, `plan check-wave-overlaps`, `state ...`, `roadmap ...`, `verify key-links`). There is no interpreter that walks steps, persists a step cursor, handles retries/timeouts/cancellation, or resumes a run. This is the central fact for the engine decision.

## Capability matrix (parallel/conditional/fan-out/approvals/checkpoints/pause-resume/cancel/retry/timeout/idempotency/versioning)

| Capability | Where it exists | Prompt vs code vs runtime | Survives parent death? |
|---|---|---|---|
| Sequencing | step order inside each workflow; wave order in execute-waves | prompt | no |
| Parallel / fan-out | `Task(..., run_in_background: true, isolation="worktree")` dispatched one per message to avoid `.git/config.lock` races (`execute-waves.md:115-124`); herdr panes (skill) | prompt -> Claude Code Task tool / herdr (external runtime) | no (Task) / panes survive but nothing re-adopts them |
| Conditional | `if` prose, `--gaps-only`, `--wave N`, `PARALLELIZATION`, `USE_WORKTREES`, status tables | prompt (plus `init` JSON facts) | n/a |
| Approvals | `AskUserQuestion`, "Retry plan?"/"Continue?" prompts, `--interactive` | prompt -> harness UI | no durable pending-approval record |
| Checkpoints | checkpoint plans between waves (`execute.md:513 checkpoint_handling`, `execute-waves.md:507`), `.rcode/references/checkpoints.md` (778 lines, lazily loaded) | prompt | state in files only if the LLM writes them |
| Pause / resume | `pause-work.md` writes `.rcode/HANDOFF.json` + `.rcode/.continue-here.md`; `pre-compact` hook refreshes HANDOFF.json (`rcode-hooks.cjs:448-530`); `resume-work.md` | prompt + one hook | file-based yes; see RAES-54 path bug |
| Cancel | none for workflows; launcher `POST /api/stop` kills one PTY (`orchestrator.js:711-725`) | code (launcher only) | n/a |
| Retry | "Retry plan?" ask-user (`execute-waves.md:485-501`); executor-name fallback chain (`execute-sprint.md:150`); no automatic retry/backoff | prompt | no |
| Timeout | ad-hoc: executor lock timeouts in bash (60 s acquire, 300 s stale, `execute-waves.md:189-212`), codebase-mapper "3 minutes without output" rule, hook circuit breakers (`rcode-hooks.cjs:1258-1300`); none per step/agent | prompt/bash | no |
| Idempotency | file-existence: skip plans with SUMMARY.md; `begin-phase` complete->executing needs `--force`; `sprint init-all` idempotent by id; installer idempotent | code (partial) + prompt | yes (files) |
| Versioning | `state.json.schema_version` + `migrateState` (`state-schema.cjs`, `state-io.cjs:185-200`); workflows have no version, rely on package version; installed copies hash-tracked in `files-manifest.csv` | code for state only | yes |
| Partial failure | per-wave spot checks (SUMMARY exists + commits found + no `Self-Check: FAILED`), `PRIOR_WAVE_FAILED` flag, "Continue/Stop?" (`execute-waves.md:441-505`) | prompt | no |
| Observability | `executions[]` log, `.planning/agent-history.json` (no writer exists), banners | partial | partial |

## Findings

### RAES-50 Workflows are LLM-interpreted prompts, not state machines
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute.md (1145 lines), execute-waves.md (515), execute-sprint.md (771), autonomous.md (1015), resume-work.md (377), pause-work.md (253), undo.md (432); cli/workflow.js:1-99
- Evidence: `execute-waves.md` is a single `<step name="execute_waves">` containing numbered natural-language steps, bash blocks the model must run, pseudocode ("seen_files = {}"), and "Report completion - spot-check claims first". `cli/workflow.js` literally exposes them as readable markdown "operative instructions" for Codex/Copilot/Grok. Commit history shows the failure mode: `classify-plan` was added because "the orchestrating LLM never actually carried out the prose pseudocode" (`execute-waves.md:62-70`, issue #1021).
- Test evidence: test/workflow-behavioral.test.cjs and workflows-state-gating.test.cjs assert that *wording/gates exist in the markdown* (e.g. execute.md calls `record-execution` after `phase complete`); no test executes a workflow.
- Maturity / limitations: correctness is probabilistic; every gate is a sentence.
- Architectural consequence: a durable engine would have to move *state, scheduling and gates* out of prose while leaving *work* (planning, coding) to LLM steps.
- Confidence: high

### RAES-51 The deterministic helper layer is real and is the right seam for an engine
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/rcode-tools.cjs (init :383, cmdInitExecute :918, phase-plan-index :2046, check-wave-overlaps :2165, classify-plan :2265, resolve-model :2875, handoff :3137); rcode/bin/lib/state-*.cjs, roadmap.cjs, phase.cjs, verify.cjs, progress.cjs
- Evidence: `init execute` returns JSON (plans, waves, flags, config, paths); `state` subcommands (begin-phase, complete-phase, record-execution, add-blocker, sync --from-disk, workstream-*) mutate `.rcode/state.json` under a write lock; `verify key-links` checks cross-plan wiring (used at `execute-waves.md:484-505`). State is migrated on read (`migrateState`).
- Test evidence: test/rcode-tools-subcommands.test.cjs and cli-subcommand-parity.test.cjs (existence/usage), state-digest, state-reader-resolve-active-phase, workflows-state-gating; behavioural coverage of wave computation, classify-plan and state transitions is thin (none found for phase-plan-index wave math or resolve-model).
- Maturity / limitations: three known divergences - two wave algorithms (RAES-09), two model resolvers (RAES-24), `classify-plan` substring false positives (RAES-19).
- Architectural consequence: engine = thin runner over these subcommands, after unifying the duplicates.
- Confidence: high

### RAES-52 Parallelism and fan-out depend on the parent session and an undefined switch
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute-waves.md:6,10-50,115-124,297-318; rcode/workflows/execute.md:95,352-356
- Evidence: parallel iff `PARALLELIZATION=true` - never assigned anywhere (execute.md:95: "`parallelization` is not a real field... don't gate on it"); effective switch is `workflow.use_worktrees` (default true, execute.md:352-353). Fan-out dispatch must be one Task per message with `run_in_background: true` to avoid `git worktree add` lock races. Completion fallback: if Task() never returns, spot-check SUMMARY.md + `git log --grep` (:297-318) - a heuristic poll, with a documented Claude Code runtime bug workaround (`classifyHandoffIfNeeded`, :480).
- Test evidence: none for wave execution.
- Maturity / limitations: merge-back of `worktree-agent-*` branches is a 100-line bash loop in prose (:329-430) including "orchestrator file protection" for STATE.md/ROADMAP.md and a resurrected-file cleanup (#604, #1756 comments).
- Architectural consequence: the most failure-prone logic (worktree merge, state ownership) is untested prose.
- Confidence: high

### RAES-53 Approvals and checkpoints exist as conversation, not as durable records
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute.md:513 (checkpoint_handling); rcode/workflows/execute-waves.md:441-505; rcode/references/checkpoints.md; rcode/workflows/autonomous.md (`handle_blocker` step ~:910)
- Evidence: gates are `AskUserQuestion`/chat prompts. Checkpoint plans run between waves in the main context. Autonomous mode "pauses only for explicit user decisions". The user's answer is not recorded as an approval object tied to a plan and commit (only blockers/decisions may be appended via `state add-blocker`/`add-decision`).
- Test evidence: none.
- Maturity / limitations: if the session dies at a gate, the pending question vanishes; resume must rediscover it.
- Architectural consequence: pending approvals should be first-class engine state with owner, subject, timestamp.
- Confidence: high

### RAES-54 Pause/resume writes and reads different locations
- Classification: Partially implemented (defect)
- Path(s): rcode/workflows/pause-work.md:4,115-175 (writes `.rcode/HANDOFF.json`, `.rcode/.continue-here.md`); rcode/bin/rcode-hooks.cjs:448-530 (pre-compact writes `.rcode/HANDOFF.json`); rcode/workflows/resume-work.md:86-90,114-129 (reads `.planning/HANDOFF.json`, `.planning/phases/*/.continue-here*.md`)
- Evidence: `ls .planning/HANDOFF.json` -> absent; `.rcode/HANDOFF.json` -> present (stale, dated 2026-05-22, phase "Dashboard command runner"). resume-work's "primary resumption source" `cat .planning/HANDOFF.json 2>/dev/null || true` therefore finds nothing for handoffs produced by pause-work or the hook. A separate `rcode-tools handoff write/read` mechanism stores `~/.rcode/handoffs/*.json` and `.rcode/handoff-latest.json` (:3137-3150), a third location. Crash-recovery path (PLAN without SUMMARY + EXECUTION-LOG.md tail, resume-work.md:131-138) works independent of these.
- Test evidence: none found for pause/resume path agreement (grep test/ for `HANDOFF`: no match for resume reading).
- Maturity / limitations: graceful pause/resume is likely broken unless a SessionStart path elsewhere surfaces the file (not found in rcode-hooks.cjs sessionStart, :1199).
- Architectural consequence: single resume token location owned by code, not by three prompts.
- Confidence: high on path mismatch; medium on end-to-end impact

### RAES-55 Retry, timeout and cancellation are absent as mechanisms
- Classification: Not implemented
- Path(s): rcode/workflows/execute-waves.md:441-505; rcode/workflows/execute-sprint.md:150; rcode/agents/rcode-codebase-mapper.md:33-39; rcode/bin/rcode-hooks.cjs:1258-1300
- Evidence: failures route to "Retry plan?"/"Continue?" questions; only automatic fallback is `subagent_type` name substitution (persona -> executor -> `rihal-executor` -> inline). Timeouts are scattered instructions (mapper partial-output rule, bash lock timeouts) and hook crash circuit breakers; no per-step/agent deadline. Cancel: none outside killing the launcher PTY.
- Test evidence: none.
- Maturity / limitations: a hung executor is detected only by a human or the heartbeat/idle heuristic (RAES-17).
- Architectural consequence: engine must own deadlines, attempt counters and cancellation tokens.
- Confidence: high

### RAES-56 Idempotency and re-execution: SUMMARY.md is the only completion marker
- Classification: Partially implemented
- Path(s): rcode/workflows/execute.md:490,612,1129-1136; rcode/bin/rcode-tools.cjs:2076,2107; rcode/bin/lib/state-phase-lifecycle.cjs:257-259; rcode/workflows/execute-waves.md:329-430
- Evidence: re-running `/rcode-execute <phase>` skips plans with SUMMARY.md and resumes at the first incomplete plan (:1136). A plan whose executor committed some tasks then died has commits but no SUMMARY -> re-execution starts the plan over with no knowledge of those commits (EXECUTION-LOG.md is read by resume-work but not by execute, and it is only prompt-requested). Worktree branches left by a dead parent are merged/removed only when a later run reaches the cleanup loop; a leak check merely prints a warning (:420-430).
- Test evidence: none for partial-failure re-execution.
- Maturity / limitations: double-applied commits possible; "atomic commits per story" makes duplicates detectable by `git log --grep` but nothing does it before re-run.
- Architectural consequence: attempt records with `git_base_sha` and per-task commit shas; skip tasks already committed.
- Confidence: high

### RAES-57 /rcode-rerun does not match how execution decides what to run
- Classification: Documentation or prompt only (likely non-functional)
- Path(s): rcode/workflows/rerun.md:44-72; rcode/bin/lib/state-decisions.cjs:99-110; rcode/bin/lib/state-ids.cjs:151-232; rcode/workflows/execute.md:490,612; rcode/bin/lib/state-phase-lifecycle.cjs:257-259
- Evidence: rerun resets `executions[].status = "pending"` / `reset_at` and claims "The executor will see status=pending in state.json". But `executions[]` entries written by `record-execution` have fields `plan, tasks, duration_ms, commit_hash, committed_at` - no `plan_id`, no `status`; nothing in execute*.md or rcode-tools reads `executions[].status`; execute skips by `has_summary`. rerun neither deletes SUMMARY.md nor passes `--force` to `begin-phase` (which throws for a complete phase). Its examples use `03-02` while `resolve-id` accepts `NN`, `NN.MM`, `NN.MM.TT`, `M{N}`.
- Test evidence: none (no test references rerun).
- Maturity / limitations: expect either a no-op ("all plans have summaries") or a begin-phase refusal.
- Architectural consequence: re-execution must be an engine operation creating a new attempt, not a state flag flip.
- Confidence: high on the mismatch; medium on observed end behaviour (not run)

### RAES-58 /rcode-replay is a council replay, not workflow replay
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/replay.md:1-60
- Evidence: purpose "Re-run a past council session with the same question"; resolves `.planning/council-sessions/council-*.md`. No execution-run replay exists anywhere.
- Test evidence: none.
- Maturity / limitations: naming invites confusion with engine replay/rerun.
- Architectural consequence: reserve "replay" for event-log replay if an engine is built.
- Confidence: high

### RAES-59 Versioning exists for state, not for workflows
- Classification: Partially implemented
- Path(s): rcode/bin/lib/state-schema.cjs:34-130; rcode/bin/lib/state-io.cjs:185-200; .rcode/_config/files-manifest.csv
- Evidence: `schema-status` / `migrate-schema`; every write stamps `schema_version`; migrations on read. Workflow files carry no version; a run started under one version of `execute.md` and resumed after `rcode update` follows the new text.
- Test evidence: no state-schema test found by name (state-digest and reader tests exist).
- Maturity / limitations: mid-run upgrade safety unknown.
- Architectural consequence: stamp `workflow_version` into the run record at start.
- Confidence: medium

### RAES-60 Self-healing claims that are inert
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute-sprint.md:159-176 (line 164 `rm -f` before line 165 test); rcode/bin/rcode-tools.cjs:660-664
- Evidence: see RAES-04. Same pattern as the earlier-fixed dead gate flag (#1090 in execute-waves.md:477-505) - gate variables declared but never set.
- Test evidence: none.
- Maturity / limitations: recurring class: prose gates reference state no code produces.
- Architectural consequence: add a lint that every `$VAR` gate in workflows is assigned in the same file or produced by `init` JSON (partially present as `workflow-config-audit`, which reported 130 audited, 0 stale when run).
- Confidence: high

### RAES-61 State writes: lost updates and lock semantics matter more once steps run concurrently
- Classification: Partially implemented
- Path(s): rcode/bin/lib/state-io.cjs:184-241; rcode/workflows/execute-waves.md:329-430, 5.6
- Evidence: see RAES-05. Worktree executors are told not to touch STATE.md/ROADMAP.md precisely because the writer is single-process by convention; the merge loop restores main's copies after each merge.
- Test evidence: none for concurrency.
- Maturity / limitations: safe only under the "orchestrator is single writer" convention.
- Architectural consequence: an engine with one writer process removes the convention.
- Confidence: high

### RAES-62 Gating on completion lives in prompts; one external guard exists in git hooks only for commits
- Classification: Partially implemented
- Path(s): rcode/workflows/execute-verify-phase-goal.md:59,108-113; rcode/bin/lib/state-phase-lifecycle.cjs:296-340; .claude/hooks/block-unregistered-phase-writes.sh; test/workflows-no-verify.test.cjs; test/stop-verify-hook.test.cjs
- Evidence: verify-phase requires `falsification: upheld` in prose; code ignores it at complete-phase (RAES-11). A Claude hook `block-unregistered-phase-writes.sh` guards direct writes to `.planning/phases/` (rcode-tools.cjs:1401 admits the rule "is currently convention, not mechanically enforced" in generated CLAUDE.md text, yet a hook script exists in the repo `.claude/hooks`). `workflows-no-verify` asserts workflows never instruct `--no-verify`.
- Test evidence: as listed.
- Maturity / limitations: hook coverage is per-IDE (Claude only).
- Architectural consequence: enforcement belongs in the transition function of the engine.
- Confidence: medium

### RAES-63 Recommendation: build a small own engine ("run ledger + runner"), not an adapter to a general workflow platform, not nothing
- Classification: Not implemented (recommendation)
- Path(s): n/a (design)
- Evidence for the decision:
  - **Why not "none":** documented failures are all state/gating problems prompts cannot fix: dead interrupted-agent detector (RAES-04/60), rerun mismatch (RAES-57), HANDOFF path split (RAES-54), unenforced completion gate (RAES-11), duplicate-wave algorithms (RAES-09), SUMMARY.md-only idempotency (RAES-56). Each recent fix (#1021 classify-plan, #1090, #1097) moved logic from prose to code - the trend already points to an engine.
  - **Why not an adapter to Temporal/Argo/Airflow/LangGraph-style external platforms:** rcode ships as an npm package installed into arbitrary projects (`npx @hanzlaa/rcode`), Node stdlib-only helpers, no server requirement, loopback-only dashboard. Steps are LLM sessions in Claude Code/Codex/etc. whose lifecycle the engine does not control; an adapter would add an operational dependency larger than the problem, and still need the same ledger, leases, and verification semantics.
  - **What "own lightweight engine" should be (scope-capped):** (1) one single-writer process or file-lock-protected SQLite/JSONL ledger under `.rcode/runs/` (run, task, attempt, lease, approval, event); (2) a runner that reads a *declarative* plan (the existing SPRINT frontmatter: `depends_on`, `wave`, `files_modified`, `owner`, `autonomous`, `sequential`, plus new `deadline`, `max_attempts`, `verify:` commands) and admits ready tasks subject to `max_parallel` and file-claim conflicts; (3) pluggable *launchers* (Claude Code `Task`, `server/orchestrator.js` PTY, herdr pane, headless CLI) behind one interface; (4) verifier hooks that gate `reported -> verified` and `complete-phase`; (5) the existing workflow markdown stays as the *work content* of an LLM step, invoked by the runner. Keep `rcode-tools` as the CLI surface. Out of scope: general DAG authoring, distributed workers, cron.
  - **Migration path:** (a) fix RAES-54/57/60/22 first (cheap, independent); (b) unify wave computation and cycle errors (RAES-09); (c) add ledger + `phase-plan-index`-driven ready-queue read-only ("shadow mode") that records what the LLM loop did; (d) promote to active scheduler for `execute` only; (e) later wrap herdr/launcher.
- Test evidence: n/a
- Maturity / limitations: judgement-based; no prototype built (investigation only).
- Architectural consequence: engine = ledger + scheduler + verifier gate; prompts remain for cognition.
- Confidence: medium-high

## Unknowns
- Observed behaviour of `/rcode-rerun` and pause/resume end to end (not executed; only code/prose read).
- Whether SessionStart or another hook re-surfaces `.rcode/HANDOFF.json` to the model (not found in rcode-hooks.cjs, may exist in installed settings.json hooks outside the audited files).
- Completeness of `autonomous.md` blocker/iteration behaviour (read headings and Skill()/Task() sites only, not all 1015 lines).
- Real failure rates of LLM-run waves (no telemetry in repo; `.planning/` excluded by brief).
