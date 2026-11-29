# 04 - Raees orchestrator audit (PREFIX RAES)

Repo: rihal-code, branch fix/first-run, HEAD c017a1f7 (dirty tree untouched). Investigation only. Finding IDs RAES-01..RAES-19 live here; RAES-20+ are in 05/06/08.

## Verdict in one paragraph

"Raees" is **three prompt artifacts plus one unrelated executable**:
(a) a persona/agent prompt (`rcode/agents/rcode-orchestrator.md`, 94 lines), (b) a skill prompt (`rcode/skills/agents/orchestrator/SKILL.md`) and a shared contract (`rcode/agents/rules/orchestrator/contract.md`), both of which tell the *current LLM session* to behave as orchestrator, and (c) the `rcode-herdr-orchestration` skill, a prose runbook for driving the external `herdr` multiplexer. The executable `server/orchestrator.js` (930 lines, read in full) is **not** the Raees orchestrator: it is a loopback HTTP+WebSocket **PTY session launcher** for the dashboard. It has no task graph, no scheduler, no dependency logic, no recovery. No code anywhere in the repo launches, supervises, recovers or schedules agents on behalf of Raees. `contract.md:3-6` says so explicitly: "rcode has no separate process dispatching on your behalf... The session running those workflows IS the orchestrator."

## Explicit answers (each with evidence)

| # | Question | Answer | Evidence |
|---|---|---|---|
| 1 | Executable orchestrator or prompt? | **Prompt** for Raees. `server/orchestrator.js` is an executable *session launcher*, not an orchestrator. | `rcode/agents/rcode-orchestrator.md:1-94`; `rcode/agents/rules/orchestrator/contract.md:3-6`; `rcode/skills/agents/orchestrator/SKILL.md:53` ("No live routing mechanism exists yet... no Task() call, no rcode-raees* subagent"); `server/orchestrator.js:1-27` |
| 2 | Can it launch agents independent of the parent LLM session? | **Only the dashboard launcher can**, one session per click/API call: `pty.spawn(runner.bin, runner.args(model, cmd))` in `handleRun` (`server/orchestrator.js:646-651`). It launches a *fresh interactive CLI* with one slash command (`/rcode-dev-story <id>` by default, :636). It cannot express "after A and B finish, start C". The workflow engine (`execute-waves.md`) spawns via the parent session's `Task()` tool, so it is parent-bound. | `server/orchestrator.js:121-198, 561-709`; `rcode/workflows/execute-waves.md:115-124` |
| 3 | Recover after the parent dies? | **No orchestrator-level recovery.** Sessions live in an in-memory `Map` (`server/orchestrator.js:239`); on server exit they are gone, and children are held by the PTY handle with no detach/reattach code (no tmux/setsid; confidence medium on OS-level SIGHUP behaviour). What exists is *artifact-derived resume by a new LLM session*: `has_summary` skip (`rcode-tools.cjs:2076,2107-2130`), `resume-work.md:82-138` (plans without SUMMARY.md, tail of `EXECUTION-LOG.md`, `HANDOFF.json`). `EXECUTION-LOG.md` is only requested by an on-demand rule file (`agents/rules/executor/execution-flow.md:82-86`); no code writes or validates it. The interrupted-agent detector is dead code (RAES-04). | see RAES-04 |
| 4 | Durable task state? | **Partial.** `.rcode/state.json` via `writeState` (temp+rename, `state-io.cjs:185-241`) and per-plan files on disk (SPRINT/SUMMARY/VERIFICATION). Dashboard runs: `~/.rcode/orch-history.json` (global, keyed by `storyId` only, cap 200, `orchestrator.js:241-274`) and `.rcode/board-overrides.json` (:305-342). No per-agent assignment/lease/attempt record. `state.executions[]` is a flat log (`state-decisions.cjs:99-110`), not a task table. | RAES-05 |
| 5 | Discover live external sessions? | **Not implemented in code.** Only the launcher's own `sessions` map is visible via `GET /api/sessions` (:529-554). herdr discovery is prose (`herdr pane list`, `rcode-herdr-orchestration/SKILL.md:77-90`). Nothing parses herdr/tmux/other claude processes. | RAES-06 |
| 6 | Understand capacity? | **Not implemented.** Prose only: wave size 3-5 (`rules/wave-design.md`), cost ceiling ~20 agent-waves (`rules/orchestrator-rhythm.md:59-60`). No config key, no memory/CPU/token/rate-limit probe. `execute-waves.md:6,48` gates on `PARALLELIZATION`, a variable defined nowhere (`execute.md:95` itself says "parallelization is not a real field"). | RAES-07 |
| 7 | Detect conflicting assignments? | **Plan time: yes, in code** (`plan check-wave-overlaps`, `rcode-tools.cjs:2165-2225`, invoked from `plan.md:1001`). **Execute time: prompt only** (pseudocode in `execute-waves.md:10-50`, mkdir spinlock text :189-212). Campaign mode: `SHARED.md` claim lines, append-only convention, no enforcement. | RAES-08 |
| 8 | Schedule by dependency completion? | **Partial.** Waves are computed deterministically from `depends_on` (`phase-plan-index`, `rcode-tools.cjs:2046-2140`) but *run* by the LLM wave loop; there is no "ready queue" that fires a task when its last dependency is verified. Two divergent wave algorithms exist (RAES-09). | RAES-09 |
| 9 | Prevent duplicate execution? | **Weak.** (i) file-existence skip: plans with `SUMMARY.md` are skipped (`execute.md:490,612`); (ii) launcher refuses a second *running* session with the same `storyId` (409, `orchestrator.js:625-629`) - in-memory only; (iii) `begin-phase` refuses complete->executing without `--force` (`state-phase-lifecycle.cjs:257-259`). No lease/claim/idempotency key; two parent sessions can execute the same plan concurrently. | RAES-10 |
| 10 | Enforce completion criteria? | **Prompt only, with one advisory code surface.** `<done>` checks are instructed (`execute-waves.md` done_field_protocol). `complete-phase` does not read VERIFICATION.md (`state-phase-lifecycle.cjs:296-340`, only warns on planned->complete and stale executing). `state sync --from-disk` *surfaces* `self_certified_phases` but explicitly does not demote (`state-lifecycle.cjs:465-480`). Zero tests mention `falsification`. | RAES-11 |
| 11 | Reported vs verified completion? | **Distinguished in prose, conflated in the one executable.** Prompts: "Artifacts Produced (pending verify/review gates)" (`execute-waves.md:465`), "Never mark work complete on an agent's say-so" (`rcode-orchestrator.md:84-86`). Launcher: PTY exit code 0 => board status `done` (`orchestrator.js:687-694`) and `POST /api/task-status` accepts any client-supplied `done` (:765-780). | RAES-12 |
| 12 | Multi-repo? | **Not implemented as orchestration.** Single `PROJECT_ROOT` enforced per launcher (`orchestrator.js:57-59, 372-392`, header check). Only multi-repo support is `sub_repos` -> `commit-to-subrepo` for commits (`execute-sprint.md:395-406`, `rcode-tools.cjs:1531-1560`). No cross-repo dependency, no per-repo state. | RAES-13 |

### Minimum architecture for each unsupported capability

A single small durable **run ledger** (SQLite or append-only JSONL under `.rcode/runs/`, one writer process) solves most of the gaps; the existing markdown artifacts stay as the human-readable projection.

1. **Independent launch + recovery (Q2/Q3):** a supervisor process (extend `server/orchestrator.js` or a new `rcode-run` daemon) that owns child processes, runs them detached (own session / tmux or herdr pane as the substrate), persists `{run_id, task_id, attempt, pid, pane_id, cwd, branch, started_at, heartbeat_at, state}` and, on boot, reconciles ledger vs live processes. Parent LLM becomes a client.
2. **Durable task state + idempotency (Q4/Q9):** task table `{task_id, depends_on[], owner, state: pending|leased|running|reported|verified|failed, lease_owner, lease_expires, attempt, idempotency_key = plan_id+git_base_sha}`; lease acquisition is a compare-and-swap in the single writer. Replace `has_summary` as the only guard.
3. **Live session discovery (Q5):** adapter interface `listSessions()` per substrate (herdr CLI JSON, tmux, own PTY map) feeding the ledger; match on `cwd`/branch/prompt marker.
4. **Capacity (Q6):** `max_parallel_agents`, `max_agent_waves`, per-runner token/rate budget in `.rcode/config.yaml`; scheduler admits tasks only while `running < cap`; optional host probe (free RAM) as a soft cap. Existing prose numbers become defaults.
5. **Conflict detection (Q7):** scheduler computes `files_modified` / area-claim intersection at admit time (reuse `check-wave-overlaps` logic), refusing or serialising overlaps.
6. **Dependency scheduling (Q8):** ready-queue = tasks whose dependencies are in state `verified`, not `reported`; one wave algorithm shared by plan-time and run-time.
7. **Completion criteria (Q10/Q11):** transition `reported -> verified` only by a verifier hook that checks `VERIFICATION.md status: passed` AND `falsification: upheld`, tests, or `<done>` commands; `complete-phase` and the launcher's `done` status must call it.
8. **Multi-repo (Q12):** task carries `repo` + `base_sha`; ledger keyed by repo; cross-repo `depends_on` allowed; launcher `PROJECT_ROOT` check generalised to a registered-repos allowlist.

## Findings

### RAES-01 Raees is a prompt contract, not a runtime
- Classification: Documentation or prompt only
- Path(s): rcode/agents/rcode-orchestrator.md:1-94; rcode/agents/rules/orchestrator/contract.md:1-79; rcode/skills/agents/orchestrator/SKILL.md:53,96-120; rcode/team.yaml (tactical_agents orchestrator entry)
- Evidence: persona says "Your failure mode is doing the work" and lists banner/dispatch/verify rules; contract.md:3-6 "rcode has no separate process dispatching on your behalf... Raees is not spawned as a subagent here; a subagent cannot reliably spawn the executors and planners". Frontmatter `tools: Read, Write, Bash, Grep, Glob` (line 4) - **no Task/Agent tool**, so the persona file used as `claude --agent rcode-orchestrator` (see `cli/agent.js:56`) cannot spawn anything. No agent file in rcode/agents grants Task (grep of all 46 files).
- Test evidence: agents-registry / agent-team-parity only check file<->team.yaml mapping; nothing tests Raees behaviour.
- Maturity / limitations: banner/dispatch discipline lives entirely in LLM compliance; the "orientation banner" is the only observable output.
- Architectural consequence: every orchestration guarantee in the docs is best-effort; nothing survives the parent session.
- Confidence: high

### RAES-02 server/orchestrator.js is an executable PTY launcher (view/control plane), not a planner
- Classification: Implemented but insufficiently tested
- Path(s): server/orchestrator.js:1-27 (self-description), :121-198 (RUNNERS), :561-709 (handleRun), :711-725 (stop), :857-866 (routes), :917 (127.0.0.1 bind)
- Evidence: "Spawns interactive `claude` sessions inside a real pseudo-terminal (node-pty) and bridges each one to the browser over a WebSocket." Endpoints: /api/run, /api/stop, /api/sessions, /api/runners, /api/history, /api/clean-sessions, /api/reject(ions), /api/task-status. Runners: claude, codex, copilot, gemini, grok, cursor (beta), antigravity (`untested: true`, forced unavailable, :193-197). Command allowlist for `cmd-*` ids (:80-93); non-`cmd-` ids must run a slash command (:587-598). View-only gate (:564-567). Loopback bind, bearer token, project-root header match, 1 MB body cap, storyId regex.
- Test evidence: test/orchestrator-security.test.cjs (9 tests: auth, loopback, storyId traversal), orchestrator-project-root.test.cjs (4), orchestrator-view-only.test.cjs (3). No test spawns a PTY, exercises runner argv, stop/exit lifecycle, `looksBlocked`, or board-overrides write.
- Maturity / limitations: security surface well covered; lifecycle behaviour untested. node-pty is an optionalDependency (:38-44); without it /api/run returns 503 (:620-623).
- Architectural consequence: reusable as the process-supervision substrate of a future runtime, but today it knows nothing about plans, waves or dependencies.
- Confidence: high

### RAES-03 Launched sessions are privileged, ephemeral and single-shot
- Classification: Implemented but insufficiently tested
- Path(s): server/orchestrator.js:133-135, :239, :636-651, :657-678, :680-695
- Evidence: claude runner argv always includes `--dangerously-skip-permissions` (#918 comment :127-132, warning log :642); session record lives only in `sessions` (Map, :239); scrollback capped 256 KB (:235); on exit, history persisted (:686) but the live process/PTY is gone. Default cmd `/rcode-dev-story <storyId>` (:636) - one slash command per run; follow-up is human typing over WebSocket (:797-808).
- Test evidence: none for spawn/exit.
- Maturity / limitations: no restart adoption of previously spawned CLIs; no retry; no timeout (only idle/blocked *display* heuristics, :462-515).
- Architectural consequence: "launch independent of parent LLM" is true but is human-in-the-loop terminal hosting, not autonomous orchestration.
- Confidence: high (behaviour), medium (OS-level child fate on server death)

### RAES-04 Crash recovery is artifact archaeology; interrupted-agent detection is dead code
- Classification: Partially implemented
- Path(s): rcode/workflows/execute-sprint.md:159-176 (esp. 164-165); rcode/workflows/resume-work.md:82-138; rcode/bin/rcode-tools.cjs:655-668; rcode/agents/rules/executor/execution-flow.md:82-86
- Evidence: `init_agent_tracking` runs `rm -f .planning/current-agent-id.txt` (line 164) **immediately before** `if [ -f .planning/current-agent-id.txt ]` (165), so "Found interrupted agent" can never fire. `rcode-tools.cjs:660-664` admits "there is no agent-history.json writer" - the tracking protocol (execute-sprint:173) is prose only. resume-work instead infers progress from SPRINT-without-SUMMARY plus `EXECUTION-LOG.md` ("the executor actually writes", :665) - but the log instruction lives in an on-demand rule file (executor-playbook.md:42,120 "read ... when needed") and no code/test writes or checks it.
- Test evidence: none found for resume-work crash path, EXECUTION-LOG, or agent-history.
- Maturity / limitations: granularity is per-plan (SUMMARY exists) not per-task; partial worktree branches (`worktree-agent-*`) from a dead parent are cleaned only by prose (`execute-waves.md:329-430`).
- Architectural consequence: recovery = "start a new LLM session and let it re-derive state"; needs the run ledger from the minimum-architecture list above.
- Confidence: high

### RAES-05 Durable state: atomic file write, but non-atomic read-modify-write and no task table
- Classification: Partially implemented
- Path(s): rcode/bin/lib/state-io.cjs:184-241; rcode/bin/lib/state-decisions.cjs:99-110; server/orchestrator.js:241-274,305-342
- Evidence: `writeState` writes tmp then `renameSync` (atomic replace), stale-lock PID check - but the lock (`existsSync` then `writeFileSync(lockPath)`, :217-233) is check-then-create (not O_EXCL) and only wraps the *write*; callers do `readState()` -> mutate -> `writeState()` outside the lock (e.g. record-execution :102-110), so concurrent writers can lose updates. Lock wait uses `execSync('sleep 0.05')` (:226). Dashboard history is global (`~/.rcode/orch-history.json`) keyed only by storyId, so two projects reusing `phase-3` overwrite each other's history entry (:265-266).
- Test evidence: no test of concurrent writeState found (grep `writeState` in test/: none).
- Maturity / limitations: adequate for one writer; the parallel-agent model (worktree executors, orchestrator-owned STATE merge `execute-waves.md:329-430`) works around it by convention.
- Architectural consequence: a real multi-writer runtime needs a single-writer ledger or O_EXCL/flock RMW.
- Confidence: high

### RAES-06 No live external session discovery
- Classification: Not implemented
- Path(s): server/orchestrator.js:529-554; rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md:77-90
- Evidence: `/api/sessions` iterates only `sessions` the process itself spawned. `grep herdr cli server rcode/bin` finds only uninstall.js hook-preservation lines (136, 790). herdr observation is `herdr pane list` text instructions.
- Test evidence: none.
- Maturity / limitations: an orchestrator restart forgets every agent it launched.
- Architectural consequence: need a substrate adapter (herdr/tmux/PTY) reconciled into a ledger.
- Confidence: high

### RAES-07 No capacity model
- Classification: Not implemented
- Path(s): rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/wave-design.md ("Default 4... Max 5"), rules/orchestrator-rhythm.md:59-60; rcode/workflows/execute-waves.md:6,48; rcode/workflows/execute.md:95
- Evidence: all limits are advice. `PARALLELIZATION` is referenced in execute-waves and defined nowhere in rcode/ (grep); execute.md:95 says not to gate on it. `workflow.use_worktrees` (execute.md:352-356) is the only real knob and it is a boolean, not a cap. (Project memory notes a 27 GB box OOM-killing at ~20 concurrent panes - external note, not repo evidence.)
- Test evidence: none.
- Maturity / limitations: runaway fan-out is bounded only by LLM judgement.
- Architectural consequence: add admission control to any scheduler.
- Confidence: high

### RAES-08 Conflict detection: code at plan time, prose at execute time
- Classification: Partially implemented
- Path(s): rcode/bin/rcode-tools.cjs:2165-2225; rcode/workflows/plan.md:1001; rcode/workflows/execute-waves.md:10-50,189-212; rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/wave-design.md
- Evidence: `cmdPlanCheckWaveOverlaps` returns `conflicts[]` for same-wave plans sharing `files_modified` unless the later plan has `sequential: true`. At execution, the same check is pseudocode the LLM must hand-run; commit serialisation is a bash mkdir spinlock embedded in the executor prompt (stale after 300 s). Campaign claims: agents append `area - agent N - status` to `.planning/campaign/SHARED.md`.
- Test evidence: test/workflows-state-gating.test.cjs:59 greps plan.md for the check; no behavioural test of the subcommand found.
- Maturity / limitations: path-level only (no semantic/area conflicts, globs not expanded); relies on planner having listed files_modified accurately.
- Architectural consequence: reuse the subcommand inside a scheduler admission step.
- Confidence: high

### RAES-09 Dependency scheduling is computed in code but executed by an LLM, with two divergent wave algorithms
- Classification: Partially implemented
- Path(s): rcode/bin/rcode-tools.cjs:2046-2140 (phase-plan-index, resolveWave :2104), :974-1000 (cmdInitExecute wave loop); rcode/workflows/execute-waves.md:484-505 (7b key-link check)
- Evidence: phase-plan-index: `wave(p)=1+max(dep waves)`, cycle -> `wave=1` silently. cmdInitExecute: waves from 0, `break` on cycle/missing dep leaving remaining plans at `wave: 0` (:991-1000). Different base (0 vs 1) and different failure mode. Waves gate on *completed wave*, not on specific dependency state.
- Test evidence: phase-plan-index referenced only by cli-subcommand-parity / rcode-tools-subcommands tests (existence), not wave correctness.
- Maturity / limitations: no cycle error; a failed plan only sets `PRIOR_WAVE_FAILED` for prompt loading (:477-505) rather than blocking dependents.
- Architectural consequence: unify into one function and make cycles a hard error before a scheduler consumes it.
- Confidence: high

### RAES-10 Duplicate-execution prevention is guard-by-artifact
- Classification: Partially implemented
- Path(s): rcode/workflows/execute.md:490,612,1129-1136; server/orchestrator.js:625-629; rcode/bin/lib/state-phase-lifecycle.cjs:257-259
- Evidence: skip plans with SUMMARY.md; launcher 409 on same running storyId; complete->executing needs `--force`. A SUMMARY.md written by a failed/partial agent (executor wrote SUMMARY then died) is indistinguishable from success.
- Test evidence: none found for SUMMARY-skip behaviour in tests (workflow-behavioral.test.cjs checks wording only).
- Maturity / limitations: no lease; concurrent parents race.
- Architectural consequence: lease + idempotency key in ledger.
- Confidence: high

### RAES-11 Completion criteria are not mechanically enforced
- Classification: Documentation or prompt only (with an advisory code surface)
- Path(s): rcode/bin/lib/state-phase-lifecycle.cjs:296-340; rcode/bin/lib/state-lifecycle.cjs:465-480; rcode/workflows/execute-verify-phase-goal.md:59,108-113
- Evidence: `complete-phase` sets `status=complete` with no VERIFICATION.md check. `state sync --from-disk` records `self_certified_phases` for `status: passed` without `falsification: upheld` but intentionally does not downgrade (comment :469-474), while a passed report *promotes* to `complete` (:481-485). The falsification protocol is described only in workflow prose.
- Test evidence: `grep -rn falsification test/` returns nothing.
- Maturity / limitations: protections exist against hand-edited "Complete" in ROADMAP (state-lifecycle cross-check ~:500-520) but not against an agent calling complete-phase.
- Architectural consequence: verification must be a code gate on the state transition.
- Confidence: high

### RAES-12 Reported vs verified is conflated by the one executable
- Classification: Implemented but insufficiently tested
- Path(s): server/orchestrator.js:680-695, :765-780; rcode/workflows/execute-waves.md:459-476
- Evidence: PTY exit 0 -> `setTaskOverride(storyId,'done')` for non-cmd/sprint/phase ids; `/api/task-status` writes any of todo|in_progress|blocked|done from the client. Prompts say spot-checks "confirm artifacts exist... not that the wave's goal was achieved" and label banners "pending verify/review gates".
- Test evidence: none for these paths.
- Maturity / limitations: dashboard "done" can mean "CLI exited cleanly".
- Architectural consequence: add a `reported` state distinct from `verified`.
- Confidence: high

### RAES-13 No multi-repo orchestration
- Classification: Not implemented
- Path(s): server/orchestrator.js:57-59,372-392; rcode/workflows/execute-sprint.md:395-406; rcode/bin/rcode-tools.cjs:1531-1560
- Evidence: single PROJECT_ROOT; mismatched root header -> 403 (#1037). `sub_repos` only routes commits.
- Test evidence: orchestrator-project-root.test.cjs covers the mismatch rejection only.
- Maturity / limitations: workstreams (state-workstreams.cjs) are branches of one repo's state, not repos.
- Architectural consequence: see minimum architecture item 8.
- Confidence: high

### RAES-14 Raees skill contradicts itself and writes an unread artifact
- Classification: Documentation or prompt only
- Path(s): rcode/skills/agents/orchestrator/SKILL.md:53 vs :113; :96,150
- Evidence: Overview: "no Task() call... Raees writes the plan; a human or another command carries it out". Output Format: "Otherwise dispatch: spawn the named agents via Task()". `.rcode/progress/dispatch-{date}.md` is written (:96,150) but `grep -rn "dispatch-"` finds no reader in rcode/ or cli/. Sub-skills SQ/PL/HO are "[planned - not yet implemented]" (:57-59). Skill `rcode/skills/agents/raees-orchestrator` appears in MIGRATIONS.md:104 and test/snapshots/skill-fingerprints.json:98 as a former name.
- Test evidence: skill-snapshot fingerprints structure only.
- Maturity / limitations: what a user gets depends on which of three files (persona, skill, contract) the harness loads.
- Architectural consequence: collapse to one contract file and decide whether Raees can spawn (needs Task in tools) or only plan.
- Confidence: high

### RAES-15 herdr orchestration is a prose runbook with honest limits
- Classification: Documentation or prompt only
- Path(s): rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md:1-170 (+rules/*.md, templates/heartbeat.sh, templates/STATE-template.md)
- Evidence: golden rules (use `cld`, one worktree per agent, never push, first message `/rcode-do`), Mode 1 single-shot, Mode 2 campaign with `.planning/campaign/{BACKLOG,STATE,SHARED}.md` and a `campaign-integration` branch. Heartbeat: `ScheduleWakeup` works only under `/loop` (rules/orchestrator-rhythm.md:14); `heartbeat.sh` merely touches a file every 30 s and "does NOT wake the assistant". The only executable piece is that 18-line shell loop.
- Test evidence: none (no herdr tests; skill passes skills-compliance/snapshot structure tests only).
- Maturity / limitations: durable state is hand-edited markdown; pane state read by the LLM screen-scraping `herdr pane read`.
- Architectural consequence: good operational knowledge to encode as a herdr adapter + ledger; not itself an engine.
- Confidence: high

### RAES-16 Skill duplication: repo rcode-herdr-orchestration vs user-level herdr-orchestration
- Classification: Documentation or prompt only
- Path(s): rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md (170 lines) vs ~/.claude/skills/herdr-orchestration/SKILL.md (251 lines, outside repo); installed ~/.claude/skills/rcode-herdr-orchestration/
- Evidence: both teach the same herdr loop; bodies differ (diff non-empty); both appear in the harness skill list. Descriptions overlap on "orchestrate", "run agents in herdr", "parallel audit".
- Test evidence: none.
- Maturity / limitations: guidance can diverge (e.g. golden rule 7 `/rcode-do` first message is only in the repo copy as read).
- Architectural consequence: pick one source of truth; the global one is not versioned with rcode.
- Confidence: medium (global file is user-owned, not part of audited repo)

### RAES-17 Blocked-session detection is a regex heuristic
- Classification: Experimental
- Path(s): server/orchestrator.js:460-515
- Evidence: `looksBlocked` strips ANSI and pattern-matches the last 12 lines for "do you want", y/n, "enter to select", ❯, numbered options, trailing "?"; requires 10 s idle. Used only to relabel status in `/api/sessions`.
- Test evidence: none found.
- Maturity / limitations: false positives (any trailing `?`/❯ prompt) and false negatives; no auto-unblock action.
- Architectural consequence: acceptable as UX hint; not a state signal for scheduling.
- Confidence: high

### RAES-18 Raees <-> Hussain-PM split is a convention
- Classification: Documentation or prompt only
- Path(s): rcode/agents/rcode-orchestrator.md:62-71; rcode/agents/rcode-hussain-pm.md (Work fan-out table); rcode/team.yaml (hussain-pm keywords "decompose","fan-out")
- Evidence: "Never both dispatch into the same run" - no mechanism checks it.
- Test evidence: none.
- Maturity / limitations: two orchestration surfaces plus `rcode-do` (router, `workflows/do.md`) and `rcode-next`/`rcode-autonomous`.
- Architectural consequence: a typed run object (who owns decomposition vs dispatch) would make the rule checkable.
- Confidence: medium

### RAES-19 Routing is hybrid: deterministic helpers advise, LLM decides
- Classification: Partially implemented
- Path(s): rcode/bin/lib/council-panel.cjs:1-60; rcode/bin/rcode-tools.cjs:2233-2262,3917 (select-panel); rcode/bin/rcode-hooks.cjs:786-817,929-1000 (prompt-router); rcode/data/intent-table.json (18 intents)
- Evidence: `select-panel` is a pure keyword scorer ("signal, not the verdict", contract.md Routing); `classify-plan` maps files to haitham/yousef/hanzla/executor by substring - verified false positive: `classify-plan --files=scripts/build.cjs,docs/guide.md` returns `frontend -> rcode-haitham` because "build"/"guide" contain "ui". prompt-router only nudges toward `/rcode-*` commands.
- Test evidence: test/panel-scorer.test.cjs, prompt-router*.test.cjs, router-activation.test.cjs exist; classify-plan has CLI-existence coverage only.
- Maturity / limitations: see RAES-23 in 05.
- Architectural consequence: heuristics are fine as hints but plan-owner routing should come from an explicit `owner:` (already supported for 5 personas, execute-sprint.md:19-32).
- Confidence: high

## Unknowns
- Whether node-pty children survive launcher death on every OS (not run; PTY semantics assumed, medium).
- Whether `claude --agent rcode-orchestrator` is actually used by anyone (cli/agent.js supports it; no usage evidence).
- Behaviour of the dashboard (server/dashboard.js) wrapping the launcher beyond what orchestrator.js shows (not audited here).
- Content of user-level ~/.claude/skills (outside repo) beyond the two herdr/raees skills compared.
