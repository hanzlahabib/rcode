# 12 - Durable State and Recovery

Scope: `.rcode/state.json` schema and writers, atomicity, task state machine, leases/retries, resume/replay/rerun, failure-mode recovery, persistence recommendation. Prefix MEM (continues from 11). Experiments ran on copies in the session scratchpad only.

## What is durable (survives process death) - (e)

| Artefact | Writer | Atomic? | Tracked in git | Notes |
|---|---|---|---|---|
| `.rcode/state.json` (75 KB here; 23 top-level keys, 26 phases, 61 `sprints[]`, 6 `executions[]`) | `state-io.cjs:185-241` (all `rcode-tools state *`); `cli/lib/memory-bank.cjs:197-206` | rename yes; fsync no; lock lossy (MEM-13) | yes, by design (`rcode/bin/lib/gitignore.cjs:83`) | single mutable JSON blob |
| `.planning/phases/*/*-SPRINT.md`, `*-SUMMARY.md`, `EXECUTION-LOG.md` | LLM executor (prose) | no | mostly | de facto task ledger |
| `.planning/STATE.md` | `state snapshot` (`state-lifecycle.cjs:161-193`, plain `writeFileSync`, dumps whole state.json) and LLM | no | partly | |
| `.planning/ROADMAP.md` | `roadmap.cjs:458-460, 510-512` tmp+rename (fixed `.tmp` name, no fsync) | rename | yes | |
| `.rcode/config.yaml` | `config.cjs:148-150` tmp+rename | rename | yes | |
| `.rcode/HANDOFF.json`, `.continue-here.md` | pre-compact hook (`rcode-hooks.cjs:524-526`) and pause-work prose | fixed `.tmp`, no fsync | HANDOFF yes (stale May 22) | see MEM-11 |
| `.planning/MEMLOG.md`, `~/.rcode/decisions.jsonl` | `appendFileSync` one line | append-safe | partly | the one correct concurrent pattern |
| Git commits / worktree branches | executor agents | git-atomic | n/a | strongest durable signal (`state sync-from-git`) |

Not durable: in-flight subagent status ("no code anywhere tracks whether a spawned subagent completed (there is no agent-history.json writer)", `rcode-tools.cjs:655-668`), hook circuit-breaker (`os.tmpdir()/rcode-hook-breaker-<ppid>-<name>.json`, `rcode-hooks.cjs:1258-1260`, lost on reboot by design).

## Task state machine - which states exist as persisted values

There is no task entity in state.json. Tasks are checkboxes inside `SPRINT.md`. State.json persists phase, sprint, story and a finished-plan ledger, each with its own vocabulary.

| Requested state | Persisted anywhere? | Where / value |
|---|---|---|
| pending | partly | epic story `status: 'pending'` (`state-lifecycle.cjs:~663`); `rerun.md` prose writes `"pending"` to `executions[]` which nothing reads |
| ready | no | not found |
| blocked | partly | phase status `blocked` in enum (`state-io.cjs:43`); `blockers[]` is a separate list (`state-decisions.cjs:172-246`) |
| running | yes, 3 spellings | phase `executing`; sprint `active` (`state-sprint.cjs:246`); story `in_progress` (`state-sprint.cjs:325`) |
| review | story only | story `review` (`state-sprint.cjs:325`); no review state for plans/phases (a `executed` phase awaits verification, `state-io.cjs:34-39`) |
| approval | no | human gates are prose checkpoints (`rcode/references/checkpoints.md`), not persisted |
| complete | yes, 4 spellings | phase `complete` (alias `completed`), sprint `completed`, story `done`; `COMPLETE_PHASE_STATUSES` accepts `complete|completed|executed|verified` (`state-reader.cjs:15`) |
| failed | no | not persisted at any level; failure is a transient message in the orchestrator transcript (`execute-waves.md:480-482`) |
| cancelled | no | not found |

Enums are inconsistent with live data: `PHASE_STATUS_ENUM = planned|executing|executed|complete|blocked` (`state-io.cjs:43`) but this repo's state.json has phase 21 with status `in_progress`; top-level `state.sprints[]` has 61 entries all `planned` while `phases[].sprints[]` hold the real statuses (26 completed, 14 complete, 16 planned) - two sprint lists that diverged. `state schema-status` hard-codes `CURRENT_SCHEMA_VERSION = 1` (`state-schema.cjs:23`) while `defaultState`/`migrateState` produce `schema_version: 2` (`state-io.cjs:144, 256`), so a healthy state reports `drift: true`.

## Findings

### MEM-22 State schema is a single mutable blob with drifting vocabularies and no validated task state machine
- Classification: Partially implemented
- Path(s): rcode/bin/lib/state-io.cjs:28-49, 61-146, 249-274; rcode/bin/lib/state-schema.cjs:23, 40-62; rcode/bin/lib/state-sprint.cjs:246, 267, 325; rcode/bin/lib/state-reader.cjs:15; `.rcode/state.json`
- Evidence: see table above. `migrateState` is pure and runs on every read, and `readState` writes the migration back (`state-io.cjs:165-177`), meaning a read can perform a write (including under concurrency, MEM-13). There is a 10 MB guard (`state-io.cjs:152`) but no JSON-schema validation of shape; `zod` is a devDependency bundled for the CLI but not used by state-io. `parseFlags` accepts any `--key value` into records (`state-io.cjs:277-287`).
- Test evidence: test/state-digest.test.cjs, state-reader-resolve-active-phase.test.cjs, rcode-tools-subcommands.test.cjs (single-process commands); nothing for `schema-status`/`migrate-schema`/`sync-from-git` (grep found no test).
- Maturity / limitations: transitions are not guarded: `phase set-status` validates membership in the enum (`phase.cjs:449-460`) but not legal moves (complete -> planned allowed); `sprint complete`, `story move` similar. Illegal combinations (phase `complete` with sprints `planned`: present in real data) are representable.
- Architectural consequence: a task/run state machine does not exist to be audited; it has to be introduced (see recommendation). Existing phase/sprint enums can stay as projections.
- Confidence: high

### MEM-23 Writers are atomic-by-rename but not crash-consistent and not concurrency-safe; corrupt state has no recovery path
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/lib/state-io.cjs:149-182, 185-241; cli/lib/fsutil.cjs:32-72 (correct implementation, unused by state-io); rcode/bin/rcode-tools.cjs state dispatch
- Evidence: (1) rename of `state.json.tmp` over `state.json` is atomic on POSIX so a SIGKILL mid-write leaves old or new content, not a torn file - consistent with my 3x concurrency runs where the file always parsed. (2) No `fsync` of tmp or directory, so a power loss/WSL crash after rename can still yield a zero-length or stale file on some filesystems (comment in fsutil.cjs:48-50 states exactly this risk and the fix is already in the repo). (3) Experiment: truncated state.json (first 30,000 bytes of the real file) makes every subsequent `state *` command fail with `Invalid JSON in state.json: Unterminated string in JSON at position 29948` (`state-io.cjs:179-181`); there is no `.bak`, no last-good copy, no automatic `state sync` fallback, and `session-start`/`pre-compact` silently swallow the parse error (rcode-hooks.cjs:1206, pre-compact `try {...} catch {}`), so the user sees no status and no memory (07 MEM-03). Only `state reset` (preserves decisions, `state-lifecycle.cjs:250-270`) and `state sync`/`sync-from-git` (rebuild from ROADMAP and git log, `state-lifecycle.cjs:328+`, `state-decisions.cjs:274+`) exist, and they call `readState()` which throws on corrupt JSON. Because state.json is git-tracked, `git checkout .rcode/state.json` is the de facto recovery.
- Test evidence: test/lib/fsutil.test.cjs covers `writeFileAtomic`; no test for the state-io writer, lock, stale PID, or corrupt file.
- Maturity / limitations: stale-lock handling by PID liveness works on one host only (shared network FS or containers with PID namespaces break it). Lock never expires for a live PID (a hung process holding the lock blocks all writers after 2.5 s with `state.json locked too long`, measured 2.7 s).
- Architectural consequence: swap `state-io.writeState` to use `fsutil.writeFileAtomic` and keep a rotating `state.json.bak` before overwrite; make `state sync` tolerate unparsable JSON.
- Confidence: high

### MEM-24 No leases, heartbeats, idempotency keys, or retry counters exist
- Classification: Not implemented
- Path(s): grep `heartbeat|lease|idempoten|retry_count|attempts|max_retries` over cli/, rcode/bin/, server/ (excluding node_modules): only `state-io.cjs:218-230` (lock-wait attempts counter, unrelated) and comments mentioning "idempotent" for migration/ID backfill (`state-io.cjs:45,158`, `state-decisions.cjs:97`)
- Evidence: a plan being "executed" is inferred from file presence (`SPRINT.md` without `SUMMARY.md`, resume-work.md:92-110) or a commit message grep (`git log --all --grep="{phase}-{plan}" --since="1 hour ago"`, execute-waves.md:306-314). Re-running a plan has no idempotency key: nothing prevents two orchestrators executing the same plan, or detects a half-applied plan except by reading EXECUTION-LOG.md. No attempt counter bounds retries; "Continue? / Stop?" is asked of the human (execute-waves.md:482). `debug.md` has a "3 failures escalate" rule in prose.
- Test evidence: none found.
- Maturity / limitations: the "1 hour ago" window in the spot-check means an agent that finishes after an hour of work is mis-classified as no activity.
- Architectural consequence: for unattended runs this is the largest gap: a crashed executor leaves nothing machine-readable except commits. Introduce `run_id`, `task_id`, `attempt`, `claimed_by`, `lease_until` in an event log (below).
- Confidence: high

### MEM-25 `rerun` is a prose workflow that edits fields nothing reads; `replay` is council-only
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/rerun.md:37-60; rcode/workflows/replay.md:1-165; rcode/bin/lib/state-decisions.cjs:99-111 (`record-execution`); rcode/bin/lib/state-ids.cjs:151-232 (`resolve-id`)
- Evidence: rerun instructs the model to set `executions[].status = "pending"` and `reset_at` for entries matching `executions[].plan_id`, then call `/rcode-execute`, claiming "The executor will see status=pending in state.json". Reality: `record-execution` writes `{plan, tasks, duration_ms, commit_hash, committed_at}` with no `status` and no `plan_id` (state-decisions.cjs:103-109); grep over rcode-tools.cjs and rcode/bin/lib finds no reader of `executions[].status`; the phase's own status stays `complete`, which is what execute and session-start read. So rerun's state edit is a no-op for the code that decides what to execute; any effect comes from the model's re-reading the prose. `replay` has nothing to do with tasks: it re-extracts the `## Question` from a council session file and prints a `/rcode-council ...` redirect (replay.md:1-165) and appends a decision.
- Test evidence: test/rcode-tools-subcommands.test.cjs covers `resolve-id`; nothing for rerun/replay.
- Maturity / limitations: rerun does not create a snapshot or branch and does not record that a rerun happened (except via git). `undo.md` (dirty-tree abort, git revert based) is the closest real rollback.
- Architectural consequence: there is no replay of a failed run from durable inputs. A real rerun needs (task_id, attempt+1) appended to the event log and a new worktree from the recorded base SHA.
- Confidence: high

### MEM-26 `resume-work` has two incompatible resume sources and one path nobody writes; crash recovery is inferred from files
- Classification: Partially implemented
- Path(s): rcode/workflows/resume-work.md:35-136; rcode/workflows/pause-work.md:115-135; rcode/bin/rcode-hooks.cjs:524-526; rcode/bin/rcode-tools.cjs:655-668 (init resume fields)
- Evidence: see 07 MEM-11. Additional: `init resume` returns `roadmap_exists/project_exists/planning_exists/commit_docs` only; no field says a run was interrupted (rcode-tools.cjs:660-668 says so explicitly). HANDOFF is "one-shot ... delete after resumption" (resume-work.md:123) but the file is tracked and pre-compact regenerates it every compaction. `STATE.md` reconstruction from artifacts is offered when missing (resume-work.md:332-342), a documented fallback with no code behind it other than `state sync`.
- Test evidence: precompact-hook.test.cjs only.
- Maturity / limitations: the real recovery signal (SPRINT without SUMMARY) is correct but coarse: a plan with 9/10 tasks done and a missing SUMMARY is "restart or read EXECUTION-LOG".
- Architectural consequence: unify to one machine-readable resume record written by code at each task boundary, not at pause/compaction time.
- Confidence: high

## Failure-mode trace

Legend: code = executable (b), prose = LLM instruction (a), ext = external runtime (c). Class: R retryable, P permanent, H needs human.

| Failure | What survives | Recovery in code | Recovery in prose | Class |
|---|---|---|---|---|
| Subagent crash mid-task | commits made so far; worktree + `worktree-agent-*` branch (ext); no status | none | spot-check: SUMMARY.md + commit grep within 1 h, else "failed", ask Continue/Stop (execute-waves.md:300-315, 480-482); resume-work looks for SPRINT without SUMMARY | R if tests unaffected; H to decide |
| Orchestrator (parent) crash | state.json as of last write; commits; worktrees left behind | `audit-worktrees` is prose; `worktree check` code only checks runtime dirs | resume-work inference; manual `/rcode-audit worktrees` | H |
| Machine restart / WSL crash | same; plus un-fsynced writes may be lost (MEM-23) | none | resume-work; EXECUTION-LOG.md if the executor wrote it | R (re-run plan from last commit) |
| Provider quota / rate limit / auth failure | nothing specific | none (no retry/backoff in rcode code; Task failures surface from host) | "authentication-gates" executor rule (rcode/agents/rules/executor/authentication-gates.md) treats auth as a checkpoint | R for quota (wait), H for auth |
| Invalid agent output (no SUMMARY, bad frontmatter) | file on disk | `verify` subcommands (`verify key-links`, `validate-evidence`) partially | spot-check step 4 in execute-waves | R once, then H |
| Agent hang | nothing | none (no timeout/lease) | "do NOT block indefinitely", poll SUMMARY existence (execute-waves.md:300) | H |
| Git merge conflict (worktree merge) | worktree and branch retained | none | `echo "resolve manually"; continue` (execute-waves.md:361-364) | H |
| Failed tests | commits already made | none in code | post-wave hooks run, ask "Fix or Continue" (execute-waves.md:323-327); verify-phase gate (execute.md) | R (fix-forward) |
| Context exhaustion | HANDOFF written by pre-compact; memory re-injected (600 tokens) | pre-compact hook | `/rcode-resume-work` | R |
| Stale ownership (dead agent holds claim) | `SHARED.md` line, `.commit-lock` dir, `state.json.lock` | `state.json.lock`: dead-PID break; others: none | commit lock 300 s mtime break (prose); SHARED.md: none | R |
| Corrupt state.json | git history (tracked file) | none (MEM-23) | `git checkout`; `state sync` | H |
| Duplicate execution of the same plan | nothing prevents it | none | none | P (needs idempotency key) |

## Recommendation: simplest persistence

Options considered against what exists:

1. Keep `state.json` only, fix the writer. Cheap, and needed regardless (RMW inside the lock, `wx` lock with PID+nonce, unique tmp, fsync). Does not fix: no history, no attempts, merge conflicts when tracked in git and written from worktrees, 75 KB rewritten on every event.
2. Append-only JSONL event log + derived snapshot (recommended). Per-run file `.rcode/runs/<run_id>/events.jsonl`, one JSON object per line: `task_claimed {task_id, attempt, agent, base_sha, lease_until}`, `task_heartbeat`, `task_completed {commit}`, `task_failed {class: retryable|permanent|needs_human, reason}`, `task_cancelled`. Writers use a single `appendFileSync`/`O_APPEND` write per event; the repo already uses this pattern correctly for memlog (`memlog.cjs:69-72`) and `~/.rcode/decisions.jsonl` (`state-io.cjs:294-298`). A reader folds events into current task state; a torn last line (crash mid-append) is skipped, everything before it is intact (the global-decision reader already tolerates malformed lines: `state-io.cjs:308`). Idempotency, retries, leases and replay all fall out of folding. `state.json` becomes a derived projection written by the single orchestrator (or regenerated), and the log is untracked per run (or per-worktree files merged by concatenation, which cannot conflict).
3. SQLite. Gives transactions and concurrent writers, but `node:sqlite` is experimental/absent on the supported matrix (`package.json:63-65` engines `>=18`; CI 18/20/22/24 per distillate) and the project's rule is minimal runtime dependencies (`package.json:79-81` already carries `ws`). A native module (`better-sqlite3`) adds install risk to an `npx` installer. Not justified at this scale (hundreds of events per run).

Crash-consistency reasoning for option 2: single-line appends below `PIPE_BUF`-scale sizes land at EOF atomically with `O_APPEND` on local POSIX filesystems; a crash can only truncate the final line; folding is deterministic so replay after restart reproduces state; no read-modify-write exists, hence no lost updates (the exact failure measured in MEM-13). Limits: not safe on NFS/SMB; Windows `O_APPEND` semantics differ (rcode targets Windows, memlog.cjs:69 comments assume "every platform rcode targets"); keep events under ~4 KB.

Sequence: (a) fix `writeState` (days, no schema change); (b) add `rcode-tools run event|fold|status` backed by JSONL; (c) make `execute-waves` merge step and `rerun`/`resume` call it instead of editing prose state; (d) leave `state.json` as human/dashboard snapshot.

## Unknowns
- Whether the Diwan dashboard (`server/`) writes any state (stated view-only; not traced).
- Behaviour of `state sync` on a repo with concurrently running writers (not run).
- Exact Windows semantics of rename-over-existing and `O_APPEND` for the proposed log (not testable on this box).
- Whether CI actually tests state writes under parallelism (workflow files in `.github/` not inspected).
- Real frequency of `executions: 0` ledger failures (execute.md:934 documents one historical case).
