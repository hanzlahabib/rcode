# Latency profile (PREFIX LAT)

Method: code/workflow reading plus real `time` of executable parts. All timings ran in a scratchpad COPY of the project (`.rcode`, `.planning`, state.json copied; fresh git repo; HOME and TMPDIR redirected) so no hook or CLI wrote into the real repo or real home. 5 runs each; min/median in ms, `spawnSync('node', ...)` wall clock incl. process start. Node cold-start floor on this box in the quiet run: min 23 / median 26 ms.
CAVEAT: the box got busy partway (other audit agents). The first run (WT quiet) is the primary table. The origin/main runs were taken under load (node floor 44-64 ms): treat them only as relative. All LLM/subagent latency is NOT measured here (only one prior live number exists: 455 s for 5 sequential spawns, AUDIT-golden-path.md).

## Hook timing (working tree rcode-hooks.cjs, quiet run, sample stdin)

| subcommand | min ms | med ms | stdout B | note |
|---|---|---|---|---|
| (node -e 0 floor) | 23 | 26 | 0 | |
| session-start | 85 | 94 | 6,427 | memory injection; origin/main caps to 2,776 B |
| prompt-router (trivial) | 118 | 122 | 0 | slow path even when it emits nothing |
| prompt-router (plan phrase) | 116 | 122 | 0 | emitted nothing for "plan the next phase and execute it" |
| pre-compact | 95 | 98 | 2,899 | writes HANDOFF.json (in scratch) |
| stop-verify | 52 | 56 | 0 | `git diff --name-only` + `node --check` per changed .js |
| drift | 34 | 35 | 2,350 | |
| pre-edit | 33 | 35 | 0 (211 B stderr) | |
| pre-workflow / bash-guard / post-commit / cost-track / stop / compact-nudge / pre-tool-use | 31-34 | 33-36 | 0 | ~floor + 8-10 ms |

origin/main under load (relative only): session-start med 233 vs WT 249 in the same noisy window (equal), emits 2,776 B vs 6,427 B; pre-compact 335 vs 266 (not a real regression, load); stop-verify varies with changed-file count (483 ms when the copied tree had many changed .js files, 100-165 ms after commit).

### LAT-13 Hook cost is small except three heavyweight ones
- Classification: Fully implemented and tested (hooks have tests; timings measured)
- Path(s): rcode/bin/rcode-hooks.cjs:100-1345 (dispatch 1308-1352); rcode/templates/settings-hooks.json
- Evidence: 7 of 13 subcommands cost ~floor+8 ms. session-start (+60 ms), prompt-router (+95 ms), pre-compact (+70 ms) cost most; prompt-router is the surprise because it runs on EVERY user prompt (UserPromptSubmit matcher "", both project .claude/settings.json and the template) and returned 0 B in both probes.
- Test evidence: test/ has hook tests (cost-track-hook.test.cjs etc.; not re-run).
- Maturity / limitations: absolute cost per prompt ~0.12 s on a quiet box; imperceptible vs LLM latency but nonzero on Windows/WSL-slow-fs (this box is WSL2).
- Architectural consequence: hooks are not the latency problem; their token output is (session-start 6.4 KB, ~1.6k tok est, fixed at every session; capped at 3,200 chars on origin/main, SESSION_START_MEMORY_MAX_CHARS).
- Confidence: high (timings), medium (noise caveat)
- origin/main: session-start payload ADDRESSED (cap); latency unchanged.

### LAT-14 Hook process count per event
- Classification: Implemented but insufficiently tested
- Path(s): rcode/templates/settings-hooks.json:6-100; rcode/bin/rcode-hooks.cjs
- Evidence: each hook is `sh -c '... exec node rcode-hooks.cjs <sub>'`, one node process per hook per event. Per Edit/Write: pre-edit + compact-nudge = 2 node starts (~70 ms). Per Bash call: bash-guard (PreToolUse) + post-commit (PostToolUse) = 2 (~70 ms) plus a `git rev-parse --git-common-dir` in the fallback branch when `.rcode/bin` is missing in a worktree. Per assistant response: Stop = stop-verify + cost-track + stop = 3 (~125 ms). Per prompt: 1 (~120 ms). These fire for every Bash/Edit even in non-rcode sessions in the project.
- Architectural consequence: ~0.1-0.2 s per tool event; a 100-Bash-call session adds ~7 s of hook wall-clock. A single multiplexed process (one `node` per event) would halve it. Estimate, not measured end-to-end.
- Confidence: medium
- origin/main: OPEN (not changed).

### LAT-15 stop-verify cost scales with dirty tree, runs every response
- Classification: Partially implemented
- Path(s): rcode/bin/rcode-hooks.cjs:638-725 (`git diff --name-only` fallback comment lines 647-653 admits it reports the WHOLE dirty tree; `node --check` per file at ~676)
- Evidence: 56 ms with 1 changed file, 483 ms in one run with a freshly-copied tree where many .js appeared changed (artifact of my copy, but the scaling is real). In this repo's real dirty state (7+ modified, 4 untracked) it re-checks the same files after every response.
- Confidence: medium
- origin/main: not re-read.

### LAT-16 Telemetry hooks read payload fields the Stop event probably does not carry
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/rcode-hooks.cjs:746-775 (`cost-track` reads `input.usage`), 1154-1181 (`stop` reads `input.response` and `input.usage`), 231-262 (`post-commit` reads `tool_input.output`/`input.output`)
- Evidence: Claude Code Stop/PostToolUse payloads, as I know them, carry `transcript_path`/`stop_hook_active` and `tool_response` rather than `usage`/`response`/`output` (UNVERIFIED here; no live payload captured). Consistent evidence: no `.rcode/telemetry/cost.jsonl` and no `~/.rcode/logs/token-usage.jsonl` exist on this box, and `post-commit` could never reach its commit check if `output` is empty (it returns at the `commitMatch` guard, ~line 247). Three of the Stop-chain/PostToolUse processes may therefore be no-ops.
- Test evidence: test/cost-track-hook.test.cjs uses a synthetic stdin with `usage` (fixture assumes the field); none against a real payload.
- Maturity / limitations: if confirmed, hedging-language detection and per-response cost logging are dead code in production, and rcode has zero self-measurement.
- Architectural consequence: the token claims rest on chars/4 estimators, never on usage. Cheap fix: parse `transcript_path` jsonl usage deltas in `stop`.
- Confidence: medium
- origin/main: not re-verified.

### LAT-17 rcode-tools startup is not a bottleneck; payload size is
- Classification: Fully implemented and tested
- Path(s): rcode/bin/rcode-tools.cjs (187,323 B, single file) + lib/
- Evidence (quiet run, working tree; min/med ms; stdout B): version 33/35 (6); help 33/35 (9,320); state read 41/46 (75,358 ~18.8k tok est); config-get 39/44 (5); list-agents 35/38 (875); select-panel 43/56 (1,340); classify-question 42/46 (272); agent-info 39/40 (276); resolve-model 44/50 (83); validate all 37/50 (24); roadmap detect 53/59 (29); roadmap list-phases 38/42 (4,637); phases list 42/44 (15,112); phase-plan-index 35/37 (118); find-phase 36/41 (97); audit-uat 38/42 (7,582); docs-audit 36/36 (116); project-status 35/36 (237); init execute 96 32/36 (1,551); init plan-phase 96 36/38 (3,006); plan list 35/36 (18); check-implementation-readiness 37/38 (162). origin/main (loaded, relative): state brief 45/47 -> 5,031 B (~1.26k tok est) vs state read/get 75,358 B; `state phase-status` 1 token.
- Maturity / limitations: every call is 33-60 ms, i.e. 10-25 ms above node floor; 12-25 calls per workflow = ~1 s. Bytes returned dominate, not ms. `config` with no args exits 1.
- Architectural consequence: CLI-ification of prose steps (DETERMINISTIC-CANDIDATES) saves tokens and LLM round-trips, not process time.
- Confidence: high
- origin/main: state projections ADDRESSED (workflow python3 pipes 13 -> 4 matches; `state get` without a field still returns the whole file).

## Critical path of an execute run (derived from prose)
`init execute` (36 ms) -> branch/preflight -> snapshot -> for each wave: dispatch executors one at a time with `run_in_background` (execute-waves.md:116-130) -> wait for ALL (barrier, line ~292) -> spot-check -> post-wave hook validation -> next wave -> run_verify_commands -> reviewer (blocking on critical/high, AskUserQuestion) -> uat_gate (AskUserQuestion, execute.md:827) -> verifier -> falsifier -> roadmap/state update. Wall clock = sum over waves of max(executor in wave) + serial review + verify + falsify + human gates. The only measured end-to-end number: 455 s for 5 spawns of a trivial task (golden path).

### LAT-19 Independent steps written as sequential
- Classification: Documentation or prompt only
- Path(s): plan.md:675-845 (panel at 9.5 then checker at 10), execute.md:677 -> execute-verify-phase-goal.md (reviewer then verifier then falsifier), council.md:297 (R1 parallel already), new-project-research.md:59 (4 parallel already), plan.md panel spawn "single message" (parallel already)
- Evidence: panel and checker both read only SPRINT/CONTEXT/ROADMAP and feed the same dedupe (plan.md:766-775) so they can run concurrently. The falsifier is explicitly forbidden from reading the verifier's report (execute-verify-phase-goal.md:82-85), so it can start with the verifier; reviewer and verifier are independent except that critical review findings gate the verifier.
- Maturity / limitations: speculation wastes tokens when the earlier agent fails (falsifier runs only on `passed`); saves one agent latency per phase. Estimate: panel||checker saves one checker run; verifier||falsifier saves one verifier run; no numbers measured.
- Architectural consequence: pick parallelism where the failure rate of the gating step is low (verifier pass rate, unmeasured).
- Confidence: medium
- origin/main: OPEN.

### LAT-20 Wave dispatch is serialized by design; commit lock timeout is half the documented value
- Classification: Implemented but insufficiently tested
- Path(s): workflows/execute-waves.md:116-130 (dispatch "one at a time ... git worktree add .git/config.lock"), 186-212 (spinlock: `LOCK_MAX=60`, `sleep 0.5; LOCK_WAIT=$(( LOCK_WAIT + 1 ))` per iteration, comment says "60-second timeout")
- Evidence: counter increments per 0.5 s iteration so the real wait is ~30 s, not 60 s; agents abort a wave after 30 s of commit contention (pre-commit hooks can exceed this on slow suites). Serialized spawn adds a model round trip per executor (seconds each) to wave start; agents then run in parallel.
- Test evidence: none found.
- Confidence: high (arithmetic from the prose), medium (nobody ran it)
- origin/main: not re-read (execute-waves.md identical size at v4.19.0: 25,049 B).

### LAT-21 Human gates (AskUserQuestion mentions per workflow, grep count)
- Classification: Documentation or prompt only
- Path(s): quick 0; plan 8 (existing-plans choice plan.md:378-395, stall prompt, max-iteration prompt, panel not skippable); execute 4 (review block, UAT gate, mode menu); council 6 (panel confirm council.md:285-295 skipped in yolo, drill-down 527); autonomous 5; new-project 12; code-review 0; verify-phase 0.
- Evidence: yolo/auto removes most (council.md:277 INLINE_YOLO; plan iteration cap 1). Gates cost unbounded human wall-clock; they are the largest latency in guided mode but are also the safety valves (review blocking findings, UAT).
- Confidence: medium (counts are string matches, not reachable-path analysis)

### LAT-22 Where parallelism would NOT help
- Classification: Documentation or prompt only
- Evidence: planner -> checker -> revision planner is a true data dependency chain; tasks inside one SPRINT.md are ordered and commit atomically; a wave is a barrier by design (later waves read earlier SUMMARY files); executor agents in one wave that touch overlapping files must serialize (`check-wave-overlaps`, plan.md:988-1030); verifier -> roadmap/state update; council Round 2 needs Round 1; the machine is also memory-bound at ~8-12 concurrent claude panes (MEMORY.md "agent teams memory pressure"), so wider fan-out hurts. rcode-tools/hook startup (10-25 ms) is below any parallelization benefit.
- Confidence: medium

### LAT-18 Retry and checkpoint stalls (no numeric timeouts)
- Classification: Documentation or prompt only
- Confidence: medium
- Evidence:
- Spot-check fallback for lost completion signals (execute-waves.md:297-330): "wait longer" with no numeric timeout in prose.
- plan revision loop: stall detection + AskUserQuestion; capped at 3 (1 in yolo).
- review gate: malformed REVIEW.md is treated as blocking (execute.md:~735-755), conservative and costs a human turn.
- Checkpoint protocol (checkpoints.md 30,868 B, loaded only when a task contains "checkpoint"): pauses a wave until the human responds.

## Unknowns
- True per-spawn LLM latency (no telemetry; only the single 455 s live trace).
- Real Stop/PostToolUse payload fields (LAT-16 conclusions are inference).
- Timing noise: box was loaded for the origin/main runs; quiet-run origin/main hook/CLI numbers were not obtained.
- Whether `sh -c` wrapper plus `git rev-parse` fallback adds measurable cost in worktrees (not timed).
