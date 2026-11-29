# 03 - Execution lifecycle (workstream REPO)

Traced request: user types `/rcode-execute 3` in Claude Code inside a project that ran `rcode install`. Same shape applies to every `/rcode-*` command. Sequence diagram: `architecture-diagrams.md` D2; state machine: D3. Audited tree is 4.17.0+13 (see REPO-01).

Legend used below: **[EXT]** external runtime (Claude Code); **[PROMPT]** LLM instruction in markdown, no enforcement; **[CODE]** executable code that enforces; **[DISK]** survives process death.

## 1. Step-by-step trace

| # | Step | Kind | Sync/async | Process boundary | Evidence |
|---|---|---|---|---|---|
| 0 | SessionStart hook prints primer `Phase N <status> . x/y sprints done . next: /rcode-...` and injects relevance-ranked Memory Bank chunks as `additionalContext` | [CODE] via [EXT] hook dispatch | sync, blocks session open (fail-open) | new `node` process per event | `rcode/bin/rcode-hooks.cjs:1199-1246` |
| 1 | User types `/rcode-execute 3`; Claude Code resolves `.claude/commands/rcode-execute.md` (project, or `~/.claude/commands` via global install; project copies are removed if a global duplicate exists and is not git-tracked, `cli/install.js:645-716`) | [EXT] | n/a | in-host | `rcode/commands/execute.md:1-18` |
| 2 | `@.rcode/workflows/execute.md` include is expanded into the prompt (also `@.rcode/references/*.md`) | [EXT] file include | n/a | in-host | `rcode/commands/execute.md:11-13`; `rcode/workflows/execute.md:272-275` |
| 3 | UserPromptSubmit -> `prompt-router`: skipped because prompt starts `/rcode-` | [CODE] | sync | node proc | `rcode-hooks.cjs:960-963` |
| 4 | PreToolUse(SlashCommand) -> `pre-workflow`: heuristic warning only if args look like a question for `rcode-plan`/`rcode-discuss` | [CODE], advisory | sync | node proc | `:132-182` |
| 5 | LLM reads workflow, runs bash: `node .rcode/bin/rcode-tools.cjs state set-intent build --source execute.md`, `memlog append --type event ...`, `project-status`, `init execute N` (returns JSON incl. `executor_model`, `verifier_model`, `phase_dir`, `plans`) | LLM decides to call; [CODE] executes | sync per call | new node proc per call; JSON on stdout (`:4250`) | `execute.md:43-65,334-344` |
| 6 | Mode menu (autonomous/interactive/herdr) unless `mode=yolo`/`--auto`; herdr availability cached in `config.yaml` (`workflow._herdr_*`) via `command -v herdr` | [PROMPT] + [CODE] config R/W | sync, human-in-loop | n/a | `execute.md:138-170` |
| 7 | `state begin-phase`, `phase-plan-index N`, `plan check-wave-overlaps N`, `classify-plan` -> `subagent_type` | [CODE] returns data; grouping into waves and the "do not override" rule are [PROMPT] | sync | node procs | `execute.md:476-485`; `execute-waves.md:74-95` |
| 8 | Per wave: LLM spawns `Task(subagent_type="rcode-executor", model=...)`, one Task per message with `run_in_background: true` for parallel plans, or inline sequential for Copilot/other runtimes; fallback rule: if completion signal is lost, "treat as successful based on spot-checks" (commits visible, SUMMARY.md exists) | [PROMPT] + [EXT] Task tool | async fan-out; orchestrator blocks per wave | subagent = separate LLM context managed by host (how isolation is implemented is external; Unable to verify) | `execute.md:262-285`; `execute-waves.md:116-130` |
| 9 | Subagent (agent markdown body = system prompt; tools limited by agent frontmatter, e.g. rcode-executor: Read, Write, Edit, Bash, Grep, Glob) implements stories; each commit goes through `rcode-tools commit "<msg>" --files ...` | [PROMPT] drives; [CODE] validates conventional-commits, rejects AI attribution and `--no-verify`, stages exact `--files`, verifies they were staged, no push | sync | node proc; git child | `rcode/bin/rcode-tools.cjs:1147-1260` |
| 10 | Every Bash call in any context: PreToolUse(Bash) -> `bash-guard` (exit 2 blocks); PostToolUse(Bash) after a commit -> `post-commit` (warn only) | [CODE] | sync | node proc | `rcode-hooks.cjs:336-457`, `:231-330` |
| 11 | Checkpoints: executor returns checkpoint; orchestrator pauses for human verification/decision | [PROMPT] | blocks on human | n/a | `rcode/commands/execute.md:5` (`argument-hint`), `execute.md` checkpoint steps |
| 12 | Code review gate, regression gates, security gate, verify-phase-goal (rcode-verifier subagent writes `<N>-VERIFICATION.md`) | [PROMPT] + subagents; config toggles read via `config-get workflow.*` | sync | subagents | `execute.md:584,682-700`; `execute-verify-phase-goal.md`; `execute-regression-gates.md` |
| 13 | UAT/verification gate: bash snippet greps VERIFICATION.md for `status:` and `falsification:`; outcomes `pass`/`unfalsified`/`fail`/`missing` -> `phase set-status N executed` (STOP) or fall through to `phase complete N` | the grep is bash run by the LLM (**[PROMPT]**); the status write is [CODE] with **no precondition check** | sync | node proc | `execute.md:827-905` ; `rcode/bin/lib/phase.cjs:445-480,287-345` |
| 14 | `phase complete N`, `state record-execution --plan --tasks --hash` (output no longer swallowed), `rcode-tools commit "docs(phase-N): complete phase execution" --files .planning/...` | [CODE] writes; sequence is [PROMPT] | sync | node procs | `execute.md:920-967`; `state-decisions.cjs:99-110` |
| 15 | Optional webhook notify, global-learnings copy, auto-advance chain (`workflow._auto_chain_active`) | [PROMPT]+[CODE] config R/W | | | `execute.md:976-1090` |
| 16 | Stop hooks (3): `stop-verify` (node --check / JSON.parse on changed files; falls back to `git diff --name-only`), `cost-track` (append `usage` to `.rcode/telemetry/cost.jsonl`), `stop` (hedging-language stderr nudge + token log to `~/.rcode/logs/token-usage.jsonl`) | [CODE], advisory, sync | node procs | `rcode-hooks.cjs:638-745,746-780,1154-1195` |
| 17 | PreCompact: writes `.rcode/HANDOFF.json` + `.rcode/.continue-here.md`, emits systemMessage pointing to `/rcode-resume-work` | [CODE] | sync | `:460-606` |
| 18 | Background (install time only): detached `brain pull` | [CODE] | async, detached | `cli/install.js:1686-1695` |
| 19 | On commit touching `.planning/**` (user commits, not only rcode's): git pre-commit block runs `rcode-tools state sync --from-disk`, then `git add .rcode/state.json` | [CODE] in git hook | sync | sh -> node | `cli/lib/install-hooks.cjs:474-490` |

## 2. State transitions

Phase status enum (code): `planned | executing | executed | complete | blocked` (`state-io.cjs:43`; `completed` aliased to `complete`).

| Transition | Who triggers | Enforced by code? |
|---|---|---|
| (none) -> planned | `phase add`, `/rcode-plan` | yes (`phase.cjs` add) |
| planned -> executing | `state begin-phase` (workflow step) | code sets it; ordering by prose |
| executing -> executed | `phase set-status N executed` (workflow, when verification missing/fail/unfalsified) | no precondition |
| executing/executed -> complete | `phase complete N` after gate snippet | **no**: `phase complete` does not read VERIFICATION.md; only warns if an earlier phase is still `executing` (`phase.cjs:305-325`) |
| any -> any | `phase set-status N <enum>` | enum membership only (`phase.cjs:445-480`) |
| complete (claimed) -> in_progress | `state sync --from-disk` when VERIFICATION.md `status:` is not `passed` | **yes**, sync-time cross-check (`state-lifecycle.cjs:497-520`) |
| in_progress -> complete | `state sync --from-disk` when VERIFICATION.md `status: passed` | yes; `passed` without `falsification: upheld` is only listed in `self_certified_phases` (`:469-479`) |
| any -> blocked | explicit set-status / `state add-blocker` | by call |

## 3. Findings

### REPO-15 Normal request path: 6 code touchpoints around an LLM-run workflow
- Classification: Implemented but insufficiently tested
- Path(s): see table rows 0-19; key code at `rcode/bin/rcode-hooks.cjs`, `rcode/bin/rcode-tools.cjs`, `rcode/bin/lib/*.cjs`; key prompts `rcode/workflows/execute*.md`
- Evidence: Of the ~19 steps, the deterministic code is: hook dispatch (3,4,10,16,17), JSON-returning state/config CLI (5,7,9,14), commit validator (9), git pre-commit sync (19). Sequencing, wave grouping, parallelism, subagent choice override rules, checkpoint handling and the verification gate decision logic (13) are Markdown. The subagent boundary is the host's Task tool, not an rcode process.
- Test evidence: static parity tests only (`test/workflows-state-gating.test.cjs`, `do-workflow-agent-parity.test.cjs`, `cli-subcommand-parity.test.cjs`); `test/eval/` (agent behavior eval harness: `run-eval.cjs`, `prompts.json`, `baselines/`) was not run.
- Maturity / limitations: No end-to-end test of a workflow against a real or simulated host; regression protection is "workflow text references real subcommands" plus unit tests on libs.
- Architectural consequence: Correctness of ordering (e.g. "do not call `phase complete` before the gate") rests on the LLM obeying text such as `execute.md:871` ("STOP the workflow. Do NOT call `phase complete`.").
- Confidence: high

### REPO-16 Verification gate: strong prose, post-hoc code reconciliation, no write-path enforcement
- Classification: Partially implemented
- Path(s): `rcode/workflows/execute.md:845-910`, `rcode/bin/lib/state-lifecycle.cjs:456-520`, `rcode/bin/lib/phase.cjs:287-345,445-480`, `rcode/bin/lib/progress.cjs:132,199`
- Evidence: The workflow distinguishes `missing|indeterminate|unfalsified|fail|pass` and refuses `phase complete` except on `pass` (a falsification stamp `upheld` or `human-accepted` is required); recent commit #1097 closed "unfalsified passes" in this prose. In code, `phase complete` and `phase set-status complete` never inspect VERIFICATION.md. The only code that looks is `state sync --from-disk` (downgrades unverified "complete" claims, flags self-certified passes without downgrading) and `progress` (reports completion not written back).
- Test evidence: `test/workflows-state-gating.test.cjs` (static); sync behavior covered under state tests (not enumerated per-case here).
- Maturity / limitations: A hand-edited or LLM-edited `status: passed` in VERIFICATION.md satisfies every check; "falsification" is a text stamp (`upheld`, `human-accepted`), unauthenticated.
- Architectural consequence: Completion integrity is "honor system + reconcile". For any claim of enforced verification, move the precondition into `phase complete` (code) and make the stamp produced by a tool, not typed.
- Confidence: high

### REPO-17 Parallel wave execution and state: non-atomic shared writes and a "success by spot-check" fallback
- Classification: Partially implemented
- Path(s): `rcode/workflows/execute-waves.md:116-130`, `rcode/workflows/execute.md:273-285`, `rcode/bin/lib/state-io.cjs:185-242`
- Evidence: Parallel `Task` fan-out is instructed; all executors mutate the same `state.json` via read-modify-write (REPO-11); orchestrator rule: if the completion signal never arrives but commits/SUMMARY.md exist, treat as success and continue. Worktree isolation is optional (`workflow.use_worktrees`, `execute.md:352`), and `rcode worktree` repairs gitignored runtime in worktrees (`cli/worktree.js`).
- Test evidence: `plan check-wave-overlaps` (#768) guards same-wave file overlap (`rcode-tools.cjs` `plan` case); no concurrent-state test found.
- Maturity / limitations: Without worktrees, parallel executors share one working tree and one git index; `rcode-tools commit` stages explicit `--files` which mitigates index races but not interleaved commits.
- Architectural consequence: Safe parallelism is an unproven claim; treat parallel waves as best-effort.
- Confidence: medium

### REPO-18 Crash/resume: durable files, hook-written handoff, but no run ledger of in-flight work
- Classification: Partially implemented
- Path(s): `rcode/bin/rcode-hooks.cjs:460-606` (pre-compact), `rcode/bin/lib/memlog.cjs:1-80`, `rcode/bin/lib/state-io.cjs:149-243`, `cli/doctor.js:105-140`
- Evidence: What survives process death: `.rcode/state.json` (atomic rename), `.planning/**` artifacts, git commits, `.rcode/HANDOFF.json` (only written on PreCompact, not on crash), `.planning/MEMLOG.md` (append-only table; written only when the LLM calls `memlog append`). `rcode doctor` detects "executor crashed/was killed without updating state.json" (real-phase under-reporting) heuristically (`doctor.js:105-140`). Nothing records "wave 2 plan 3 in flight, PID/agent id X": the only in-flight representation is the host's Task state, which is lost when the session dies, and the orchestrator PTY sessions in `server/orchestrator.js` (in-memory `sessions` Map; history persisted only on exit to `~/.rcode/orch-history.json`, `:241-272`).
- Test evidence: `test/precompact-hook.test.cjs`, `doctor-units.test.cjs`.
- Maturity / limitations: Resume = read artifacts and reconcile (`/rcode-resume-work`), not replay.
- Architectural consequence: Recovery granularity is sprint/story (what is committed), not step.
- Confidence: high

### REPO-19 Subagent invocation and model selection
- Classification: Implemented but insufficiently tested
- Path(s): `rcode/bin/rcode-tools.cjs` (`resolve-model`, `agent-skills`, `classify-plan`, `set-model`), `rcode/config/model-profiles.json`, `cli/lib/model-profiles.cjs`, `rcode/workflows/execute.md:689-700`
- Evidence: `init execute` returns `executor_model`/`verifier_model` from the configured profile (`quality|balanced|budget|inherit`); workflows pass `model=` into `Task(...)`. `set-model` maps aliases `sonnet->balanced`, `haiku->budget`, `opus->quality` and may store an explicit `model_override` (`rcode-tools.cjs` `cmdSetModel`). `server/orchestrator.js` hard-codes a model list for the claude runner (`fable-5, opus, sonnet, haiku`, `:96-135`). Whether the host honors the `model` argument is external.
- Test evidence: `test/agent-*.test.cjs` (registry/size/color parity), model-profiles schema (`rcode/config/model-profiles.schema.json`).
- Maturity / limitations: Model governance is profile-based and advisory; a repo-level mandate (e.g. "Sonnet only") must be set by profile/override, and the dashboard model dropdown is a separate hard-coded list that bypasses it.
- Architectural consequence: Two model-selection systems (profiles in config vs hard-coded orchestrator list).
- Confidence: medium

## 4. Sync vs async summary
- Everything in rcode's own code is synchronous, short-lived processes. The only async rcode processes: detached `brain pull` at install, the dashboard/orchestrator servers, and host-managed background Tasks.
- No queue, scheduler, retry engine, timeouts or heartbeats exist in rcode code for agent work (searched `cli/`, `rcode/bin/`, `server/`: none beyond the orchestrator's idle "blocked" heuristic, see 17-observability).

## 5. Unknowns
- How the host isolates subagents (same process vs child), their tool restrictions' actual enforcement, and what hook payload fields exist (`usage`, `changed_files`, `reads_in_session`).
- Whether `/rcode-next` truly "refuses to advance" (it is a workflow, so [PROMPT] by construction; not traced).
- Behavior under herdr multi-agent option D (separate audit: `09-runtime-and-herdr-integration.md`).
