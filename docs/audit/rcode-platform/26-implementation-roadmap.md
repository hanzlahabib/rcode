# 26 - Implementation roadmap

> CAVEAT: the audited tree is v4.17.0+13 (fix/first-run @ c017a1f7). origin/main (219ae600, v4.19.1) is 53 commits ahead (token diet, install profiles, step-file workflows) and was NOT audited here. Task P0-00 re-baselines every finding on origin/main before any P0 work is scoped. Task IDs below are stable; `proposed-backlog.json` is generated from the same source.

## Ordering logic

1. **P0 fixes correctness bugs that invalidate everything built on top** (lost state updates, ungated completion, dead resume path, forgeable/bypassable guard, installer data loss, privileged dashboard). None adds architecture.
2. **P1 adds the smallest executable layer** that turns the prose control plane into recorded, recoverable facts: append-only ledger, leases, one wave algorithm, ready-queue with admission control, budgets. Library + CLI on top of existing rcode-tools; no daemon, no SQLite, no Redis.
3. **P2 makes completion a code decision from evidence code produced** (exit codes at a clean HEAD), not from an LLM-written stamp.
4. **P3 adds runtime adapters** (local process default, Herdr optional via its structured agent API) and optional trackers (Project OS via MCP/outbox) behind interfaces.
5. **P4 is product hygiene and ecosystem** and can run in parallel with P1-P3 when owners are free.

Critical path: P0-01 -> P1-01 -> P1-03 -> P1-04 -> P1-05 ; P2-01 -> P2-03 ; both converge at milestone M1.

## Smallest end-to-end milestone (M1): "evidence-gated, ledger-backed phase on one machine"

Scope (9 tasks): P0-01, P0-02, P0-03, P1-01, P1-02, P1-03, P2-01, P2-02, P2-03. Runtime = existing `inline` path (host Task tool); LLM stays the worker. Excluded on purpose: Herdr, Project OS, MCP, scheduler admission (P1-04).

Demonstration (scripted, no LLM needed for the gate/recovery parts): a fixture phase with 2 plans. (1) A fake worker claims plan A and plan B concurrently; state writes all persist. (2) Worker B is `kill -9`ed; `run recover` reports its expired lease and the commits already on its branch; re-run skips committed tasks. (3) Plan A's gate (`node --test` fixture) is recorded with exit code and HEAD. (4) `phase complete` refuses while a required gate is red or stale and succeeds once green at HEAD. (5) The agent cannot write the evidence file (pre-edit deny).

M1 exit = release gates G1, G2, G4, G5, G9 below pass.

## Measurable release gates

Baselines are OBSERVED in this audit (source in brackets); targets are TARGETS, not results. No gate has been run against any implementation.

| Gate | Metric | Observed baseline | Target | Method | Tasks |
|---|---|---|---|---|---|
| G1 | 12 parallel `state add-blocker` persisted | 2/12, 4/12, 2/12 in 3 runs; one ENOENT crash [MEM-13] | 12/12 in 20 consecutive runs, 0 crashes | child-process fixture | P0-01 |
| G2 | `phase complete` accepted without passing VERIFICATION | accepted (code read + `phase set-status` any enum) [SEC-02, verified] | 0 accepted over >=10 fixtures | temp-repo CLI | P0-02, P2-03 |
| G3 | bash-guard corpus | `git -C`, `git -c`, `branch -D`, `gh pr merge`, `npm publish`, `curl -X POST deploy`, `checkout -- .`, `stash drop` all exit 0 [SEC-22, 6 re-measured] | 100% of must-block set blocked, 0 of named-safe set blocked, corpus >=40 | hook stdin fixture | P0-04 |
| G4 | kill -9 recovery | no machine-readable in-flight state [RAES-04, MEM-24] | 20/20 trials: lease expiry detected, no duplicate commits on re-run | fault injection with scripted worker | P1-03 |
| G5 | duplicate execution under 2 schedulers | no lease; SUMMARY.md-only guard [RAES-10] | 0 duplicates in 50 races | multi-process race | P1-03 |
| G6 | installer data loss | silent overwrite under --yes, no backup [REPO-05] | 0 unrecoverable edits; uninstall residue 0 | install/uninstall matrix on dirty tree | P0-06 |
| G7 | dashboard Host/Origin | no Host check; token to Origin-less callers [SEC-24] | foreign Host and Origin-less token request rejected 100% | HTTP fixture | P0-07 |
| G8 | agent id parity | 2 mismatches (code-fixer, code-reviewer) [RAES-22] | 0, strict test | parity test | P0-09 |
| G9 | false-complete on red build | detection low (estimated, not measured) [SEC doc 13 s5] | 100% of mutation fixtures | gates-mutation test | P2-03, P2-06 |
| G10 | resident context regression | execute chain ~130,774 B pre-diet [SEC-32] | no increase vs origin/main after diet (measure on 219ae600 first) | wc -c script | all workflow edits |

## Owner-approval summary

Approval needed (`approval_required: true` in the backlog): P0-02, P0-04, P0-06, P0-07 (defaults that change consumer behaviour); P1-06, P1-07 (replace prose merge, set default ceilings); P2-01..P2-03 (run project commands, first blocking edit policy, completion semantics); P3-02, P3-03, P3-05, P3-08 (launching agents, external binary with unverified licence, writes to the owner's work system, permission enforcement); P4-01, P4-02, P4-04, P4-05, P4-07 (new interface, packaging, publishing/legal, file removal, token spend). Repo rules also apply: no push without per-push approval; changes to CLAUDE.md/AGENTS.md/.github/workflows need explicit confirmation.

## P0 - Correctness fixes on the existing framework (no new architecture)

### P0-00 Re-baseline findings on origin/main

| Field | Content |
|---|---|
| Objective | Re-run the 12 spot-check probes and the 3 measured experiments (12 parallel state writers, bash-guard corpus, phase complete w/o VERIFICATION) against origin/main 219ae600 (v4.19.1) in a throwaway worktree; strike findings already fixed, re-scope the rest. |
| Reason (evidence) | Audit covers 4.17.0+13 only (REPO-01); 53 commits and token diet / profiles / step-file workflows were not audited |
| Affected modules | docs/audit/rcode-platform (this set); scripts in scratchpad |
| Dependencies | - |
| Complexity | S |
| Risk | low |
| Acceptance | A table finding-id -> still-present/fixed/changed with the probe output; backlog regenerated |
| Tests | none (probe scripts only) |
| Backward compatibility | n/a |
| Rollback | delete worktree |
| Owner approval needed | no (read-only; worktree needs no node_modules) |
| Owner | audit owner |

### P0-01 Single critical-section state writer

| Field | Content |
|---|---|
| Objective | Replace readState->mutate->writeState with withState(fn): O_EXCL (wx) lockfile holding pid+nonce around the whole read-modify-write, unique tmp name, fsync via existing fsutil.writeFileAtomic, rotating state.json.bak, Atomics.wait backoff (no execSync sleep), tolerant recovery when JSON is corrupt; route cli/lib/memory-bank.cjs writeFingerprint through it. |
| Reason (evidence) | MEM-13, MEM-23, MEM-06, RAES-05, REPO-11 (measured 2-4 of 12 parallel writes persisted) |
| Affected modules | rcode/bin/lib/state-io.cjs, state-decisions.cjs, state-lifecycle.cjs, phase.cjs, cli/lib/memory-bank.cjs, cli/lib/fsutil.cjs |
| Dependencies | P0-00 |
| Complexity | M |
| Risk | med |
| Acceptance | 12 parallel `state add-blocker` -> 12/12 persisted over 20 runs; kill -9 mid-write leaves valid JSON; corrupt state.json -> `state sync` rebuilds instead of throwing; works on Windows (no `sleep`) |
| Tests | new test/state-writer-concurrency.test.cjs (spawn N child procs), corrupt-file test, stale-lock test |
| Backward compatibility | same CLI surface and file format; schema_version unchanged |
| Rollback | revert commit; .bak restores last good file |
| Owner approval needed | no |
| Owner | core maintainer |

### P0-02 Transition table + interim completion guard in code

| Field | Content |
|---|---|
| Objective | Add an allowed-transition table for phase status and make `phase complete` / `phase set-status complete` / `state complete-phase` refuse unless a *-VERIFICATION.md with status: passed AND falsification: upheld/human-accepted exists (explicit --unverified flag records `unverified:true` and shows in progress). Interim only: the text stamp is still forgeable, fixed by P2-03. |
| Reason (evidence) | SEC-02, RAES-11, REPO-16, MEM-22 (verified: phase.cjs complete/set-status never read VERIFICATION) |
| Affected modules | rcode/bin/lib/phase.cjs, state-phase-lifecycle.cjs, state-io.cjs (enum), rcode/workflows/execute.md (call sites) |
| Dependencies | P0-01 |
| Complexity | M |
| Risk | med |
| Acceptance | `phase complete N` without passing VERIFICATION exits non-zero in every fixture; complete->planned rejected; workflow gate snippet and code agree |
| Tests | behavioural tests in temp repo for each transition and the --unverified flag |
| Backward compatibility | legacy phases already `complete` untouched; guard applies to new transitions only |
| Rollback | config `workflow.completion_guard: off` for one release |
| Owner approval needed | yes - changes who can mark done; owner decides default for projects with no VERIFICATION flow |
| Owner | core maintainer |

### P0-03 One HANDOFF location and stale rejection

| Field | Content |
|---|---|
| Objective | resume-work reads .rcode/HANDOFF.json (where pause-work and pre-compact write); pre-compact writes a distinct key/file so it cannot clobber pause-work's richer handoff; stamp session_id, branch, head_sha; reject mismatches; untrack .rcode/HANDOFF.json (git rm --cached) and keep it in the ignore block. |
| Reason (evidence) | MEM-11, RAES-54, MEM-26 (verified: resume-work.md:87 reads .planning/HANDOFF.json) |
| Affected modules | rcode/workflows/resume-work.md, pause-work.md, rcode/bin/rcode-hooks.cjs (pre-compact), gitignore.cjs |
| Dependencies | - |
| Complexity | S |
| Risk | low |
| Acceptance | pause-work then resume-work in a fixture finds the handoff; a handoff for another branch is reported stale |
| Tests | new test covering writer/reader path agreement (grep-free: runs both) |
| Backward compatibility | reader also accepts legacy .planning/HANDOFF.json for one release |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P0-04 bash-guard v2: tokenizer + approval file

| Field | Content |
|---|---|
| Objective | Parse argv after shell splitting; resolve git global options (-C, -c, --git-dir); add git branch -D, worktree remove --force, checkout --, restore, stash drop/clear, gh pr merge, npm publish, vercel --prod; replace the self-typable RCODE_PUSH_OK=1 prefix with a human-created approval file bound to branch+SHA checked by the hook and a git pre-push hook; fix /rcode-ship (ask before push, use the approval flow) and merge-strategy.md `reset --hard HEAD~1` instructions; fail closed on guard crash for the deny set. |
| Reason (evidence) | SEC-22, SEC-23, MEM-19 (verified: git -C/-c push, branch -D, gh pr merge exit 0) |
| Affected modules | rcode/bin/rcode-hooks.cjs, rcode/workflows/ship.md, rcode/skills/**/rules/merge-strategy.md, cli/lib/install-hooks.cjs (pre-push block) |
| Dependencies | P0-00 |
| Complexity | M |
| Risk | med |
| Acceptance | corpus of >=40 commands: all must-block blocked, all safe allowed; /rcode-ship completes a push only with approval file; guard crash on deny-set command exits 2 |
| Tests | extend test/bash-guard-hook.test.cjs corpus; ship workflow test |
| Backward compatibility | approval file is opt-in per push; RCODE_PUSH_OK accepted with deprecation warning for one release |
| Rollback | config `hooks.bash_guard.legacy_token: true` |
| Owner approval needed | yes - changes default blocking behaviour shipped to consumer projects |
| Owner | core maintainer |

### P0-05 Protected-branch check inside `rcode-tools commit`

| Field | Content |
|---|---|
| Objective | Refuse commits on main/master/develop (configurable) unless an explicit consent flag recorded in state; implements what c017a1f7's message claims. |
| Reason (evidence) | SEC-03 (verified: cmdCommit has no branch check) |
| Affected modules | rcode/bin/rcode-tools.cjs cmdCommit |
| Dependencies | P0-01 |
| Complexity | S |
| Risk | low |
| Acceptance | commit on main fails with typed error; on feature branch passes; consent recorded as event |
| Tests | temp-repo test |
| Backward compatibility | default protected list only; `workflow.protected_branches` override |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P0-06 Installer overwrite and uninstall residue

| Field | Content |
|---|---|
| Objective | (a) Never silently overwrite a managed file whose hash differs from the manifest: back it up to .rcode/backups first even under --yes; (b) --force sweep deletes only files whose hash equals the installed manifest hash; (c) uninstall removes rcode hook entries from .claude/settings.json and the CLAUDE.md block; (d) serialize --global installs with a lock. |
| Reason (evidence) | REPO-05, REPO-07, REPO-06 |
| Affected modules | cli/install.js, cli/lib/install-manifest.cjs, cli/lib/install-hooks.cjs, cli/uninstall.js |
| Dependencies | P0-00 |
| Complexity | M |
| Risk | med |
| Acceptance | edit a managed file, run install --yes: backup exists and diff reported; uninstall leaves no rcode hooks in settings.json and no managed CLAUDE.md block |
| Tests | extend install-batch5-regressions, uninstall-units, add dirty-tree test |
| Backward compatibility | backups live under .rcode/backups (already ignored) |
| Rollback | restore from backup tarball |
| Owner approval needed | yes - touches install defaults and uninstall behaviour on user machines |
| Owner | core maintainer |

### P0-07 Dashboard orchestrator privilege hardening

| Field | Content |
|---|---|
| Objective | Host-header allowlist (localhost,127.0.0.1) on both servers; require Origin on /api/orch-token; view_only default ON (run requires opt-in); replace hard-coded --dangerously-skip-permissions with configurable permission mode (default acceptEdits); /api/task-status and PTY exit 0 may set `reported`, never `done`. |
| Reason (evidence) | SEC-24, RAES-03, RAES-12, REPO-14 (verified: exit 0 -> done, client-writable done) |
| Affected modules | server/orchestrator.js, server/dashboard.js, server/lib/view-only.js, config template |
| Dependencies | P0-00 |
| Complexity | M |
| Risk | med |
| Acceptance | rebinding-style request with foreign Host rejected; run endpoint 403 until opted in; board shows `reported` distinct from `verified` |
| Tests | extend orchestrator-security tests (Host, Origin, status enum) |
| Backward compatibility | env RCODE_ORCH_PERMISSION_MODE=bypass restores old behaviour explicitly |
| Rollback | revert |
| Owner approval needed | yes - changes dashboard defaults; skip-permissions removal affects the owner's workflow |
| Owner | core maintainer |

### P0-08 Remove shell-string sink in scanner

| Field | Content |
|---|---|
| Objective | Convert execSync template in server/lib/scanner.js to execFileSync('git',[...,'--',path]); add lint test failing on execSync( with ${ in cli/ rcode/bin server/ scripts/. |
| Reason (evidence) | SEC-25 |
| Affected modules | server/lib/scanner.js, test/ |
| Dependencies | - |
| Complexity | S |
| Risk | low |
| Acceptance | path with $(cmd) in name does not execute; lint test green |
| Tests | lint test + fixture file name |
| Backward compatibility | none |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P0-09 One canonical agent id, one resolver

| Field | Content |
|---|---|
| Objective | Make file stem == frontmatter name == team.yaml id == model-profile key (rename code-fixer/code-reviewer or fix callers); fix resolve-model QUALITY_AGENTS prefix so quality profile differentiates; strict parity test (no lenient either/or). |
| Reason (evidence) | RAES-22, RAES-24, RAES-29 |
| Affected modules | rcode/agents/*.md, rcode/team.yaml, rcode/bin/rcode-tools.cjs, rcode/config/model-profiles.json, rcode/workflows/code-review-fix.md, cli/agent.js |
| Dependencies | P0-00 |
| Complexity | M |
| Risk | med |
| Acceptance | `rcode-tools resolve-model <id>` returns profile-specific model for all 46 ids; code-review-fix spawns an existing agent type |
| Tests | strict agent-team-parity; resolve-model behavioural test |
| Backward compatibility | keep old ids as documented aliases for one release |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P0-10 Repair dead gates

| Field | Content |
|---|---|
| Objective | Fix execute-sprint rm-before-test ordering (or delete the dead detector in favour of ledger P1-03); make verify artifacts / key-links fail loudly (non-zero, not 2>/dev/null) until implemented; fix schema-drift call/return contract and non-Prisma ORMs; define PARALLELIZATION or remove it. |
| Reason (evidence) | RAES-04, RAES-60, SEC-04, SEC-06, RAES-52 (verified: rm -f line 164 precedes test line 165) |
| Affected modules | rcode/workflows/execute-sprint.md, execute-waves.md, rcode/bin/lib/verify.cjs, execute-regression-gates.md |
| Dependencies | P0-00 |
| Complexity | S |
| Risk | low |
| Acceptance | each dead gate either works or reports `not implemented` visibly; workflow-config-audit extended to flag never-assigned gate variables |
| Tests | lint test for gate variables; verify.cjs unit tests |
| Backward compatibility | none |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P0-11 Trust fence and secret scan for injected context

| Field | Content |
|---|---|
| Objective | Wrap hook-injected memory/.planning excerpts in a data-not-instructions envelope with provenance; regex secret scan before injection and on memory writes; refuse injecting distillates with digest mismatch or older than threshold (use sources instead). |
| Reason (evidence) | MEM-09, SEC-20, MEM-05, MEM-04 |
| Affected modules | rcode/bin/lib/memory-select.cjs, memory-digest.cjs, rcode-hooks.cjs |
| Dependencies | P0-00 |
| Complexity | M |
| Risk | low |
| Acceptance | fixture secret never appears in additionalContext; stale distillate replaced by source chunk |
| Tests | extend memory-select tests |
| Backward compatibility | envelope text only; budget unchanged |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |


## P1 - Local execution layer (ledger, leases, scheduler, budgets)

### P1-01 Run ledger library

| Field | Content |
|---|---|
| Objective | rcode/bin/lib/run-ledger.cjs: append-only JSONL .rcode/runs/<run_id>/events.jsonl (one write per event <4 KB, O_APPEND); event types run_started, task_ready, task_claimed, task_heartbeat, task_reported, gate_recorded, task_verified, task_failed, task_cancelled, approval_requested/granted, budget_exceeded; fold() tolerant of torn last line; schema_version per event. |
| Reason (evidence) | RAES-63, MEM-24, MEM-10 (memlog/decisions.jsonl already prove the append pattern), docs/12 recommendation |
| Affected modules | rcode/bin/lib/run-ledger.cjs (new) |
| Dependencies | P0-01 |
| Complexity | M |
| Risk | low |
| Acceptance | fold(events) deterministic; torn last line skipped; 10k-event fold < 100 ms; events never modified in place |
| Tests | unit tests incl. fuzzed truncation and concurrent appenders (10 procs x 100 events) |
| Backward compatibility | additive; no existing file changes |
| Rollback | delete .rcode/runs |
| Owner approval needed | no |
| Owner | core maintainer |

### P1-02 `rcode-tools run` CLI with JSON envelope

| Field | Content |
|---|---|
| Objective | run start/event/status/fold/recover returning {ok,data,error,schema_version}; documents the envelope that later MCP wraps. |
| Reason (evidence) | RT-19, REPO-20, RT-25 |
| Affected modules | rcode/bin/rcode-tools.cjs (thin dispatch) + rcode/bin/lib/run-cli.cjs |
| Dependencies | P1-01 |
| Complexity | S |
| Risk | low |
| Acceptance | single JSON document on stdout for every run subcommand; errors in envelope |
| Tests | contract test: stdout parses as one JSON value |
| Backward compatibility | additive subcommands |
| Rollback | remove subcommands |
| Owner approval needed | no |
| Owner | core maintainer |

### P1-03 Leases, attempts, idempotency keys

| Field | Content |
|---|---|
| Objective | claim(task_id, agent, ttl) as O_EXCL claim file + event; heartbeat extends lease; expiry visible in fold; idempotency_key = plan_id + base_sha; attempt counter and max_attempts; recover() lists expired leases and half-done attempts with commit SHAs on the branch. |
| Reason (evidence) | MEM-24, RAES-10, RAES-04, RAES-56 |
| Affected modules | rcode/bin/lib/run-ledger.cjs, run-lease.cjs (new) |
| Dependencies | P1-01 |
| Complexity | M |
| Risk | med |
| Acceptance | two concurrent claimants of one task: exactly one wins (50/50 trials); kill -9 worker -> lease expires and recover reports it; re-run skips tasks already committed |
| Tests | multi-process race test; fault-injection test with scripted fake worker |
| Backward compatibility | new files only |
| Rollback | disable via config `runs.ledger: off` |
| Owner approval needed | no |
| Owner | core maintainer |

### P1-04 One wave algorithm + ready-queue scheduler

| Field | Content |
|---|---|
| Objective | Unify phase-plan-index and cmdInitExecute wave math (cycles are a hard error); scheduler admits tasks whose dependencies are `verified` (or `reported` under config), enforcing max_parallel, free-disk/RAM soft cap, file-claim overlap with glob/dir containment, and serialized_resources (lockfiles, migrations). |
| Reason (evidence) | RAES-07, RAES-08, RAES-09, MEM-15, MEM-17, MEM-21 |
| Affected modules | rcode/bin/rcode-tools.cjs (plan), rcode/bin/lib/scheduler.cjs (new), config.yaml schema |
| Dependencies | P1-01, P1-03 |
| Complexity | L |
| Risk | med |
| Acceptance | cycle fixture errors; 3-plan overlap fixture serialises; admission never exceeds max_parallel; both old commands return identical waves on acyclic input |
| Tests | scheduler unit tests, golden wave fixtures |
| Backward compatibility | old commands delegate to new function |
| Rollback | keep old functions behind flag |
| Owner approval needed | no |
| Owner | core maintainer |

### P1-05 Shadow mode in execute workflows

| Field | Content |
|---|---|
| Objective | execute / execute-waves / execute-sprint call run event at claim, report, merge, gate; scheduler runs in shadow (records what it would admit) and diffs vs LLM wave loop; no behaviour change. |
| Reason (evidence) | RAES-63 migration step c |
| Affected modules | rcode/workflows/execute*.md, rcode-tools run |
| Dependencies | P1-02, P1-04 |
| Complexity | M |
| Risk | low |
| Acceptance | after N real phases, divergence report available; zero workflow regressions |
| Tests | workflow-behavioral tests; one dogfood phase |
| Backward compatibility | pure additive calls with `// true` removed only for run event (output not swallowed) |
| Rollback | remove the calls |
| Owner approval needed | no |
| Owner | core maintainer |

### P1-06 Wave merge and git preflight subcommands

| Field | Content |
|---|---|
| Objective | `wave merge <branch>` (merge, restore orchestrator-owned files, abort and record on conflict, require merge-base --is-ancestor before any branch -D / worktree remove), `git preflight` (dirty list, base SHA, stash refs recorded in ledger); execute calls both. |
| Reason (evidence) | MEM-14, MEM-18, MEM-19, MEM-16 |
| Affected modules | rcode/bin/lib/wave-merge.cjs (new), rcode/workflows/execute-waves.md |
| Dependencies | P1-01 |
| Complexity | M |
| Risk | med |
| Acceptance | conflict leaves worktree+branch and a ledger event; clean merge removes both; dirty tree start refused |
| Tests | temp-repo tests with real git |
| Backward compatibility | prose path kept behind flag one release |
| Rollback | flag off |
| Owner approval needed | yes - replaces ~100 lines of prose merge logic |
| Owner | core maintainer |

### P1-07 Run budgets in code

| Field | Content |
|---|---|
| Objective | max_phases, max_spawns, max_wall_clock, max_output_bytes checked before each dispatch; stored in ledger so they survive /clear; /rcode-autonomous refuses past budget; single usage logger keyed by run/phase/agent reading transcript when usage is absent. |
| Reason (evidence) | SEC-33, SEC-31, RAES-07 |
| Affected modules | rcode/bin/lib/budget.cjs (new), rcode-hooks.cjs (merge two loggers) |
| Dependencies | P1-01 |
| Complexity | M |
| Risk | low |
| Acceptance | autonomous fixture stops at budget with budget_exceeded event |
| Tests | unit + hook tests |
| Backward compatibility | additive; default budgets generous |
| Rollback | config off |
| Owner approval needed | yes - sets default ceilings for unattended runs |
| Owner | core maintainer |

### P1-08 state.json becomes a projection

| Field | Content |
|---|---|
| Objective | Phase/sprint status in state.json derived from ledger + artifacts; one status vocabulary with aliases; fix top-level sprints[] divergence and schema-status 1 vs 2. |
| Reason (evidence) | MEM-22, REPO-10 |
| Affected modules | rcode/bin/lib/state-*.cjs |
| Dependencies | P1-01, P0-02 |
| Complexity | M |
| Risk | med |
| Acceptance | derived status equals artifact-derived status on this repo's own state.json; no illegal combos |
| Tests | state migration test on a copy of real state.json |
| Backward compatibility | migrateState handles old shape |
| Rollback | revert migration |
| Owner approval needed | no |
| Owner | core maintainer |

### P1-09 Run halt / quarantine and incident record

| Field | Content |
|---|---|
| Objective | `run halt --reason` writes a run_halted event: scheduler stops admitting, adapters cancelTask, leases revoked, tasks whose claimed files or declared dependencies intersect the incident are marked blocked (needs_human), incident record lists evidence paths and requests owner approval as a ledger event; optional tracker mirror (Project OS task_block / finding_create). |
| Reason (evidence) | Spec scenario G; RAES-53, SEC-22 (no exfil guard), RAES-12 |
| Affected modules | rcode/bin/lib/run-ledger.cjs, scheduler.cjs, adapters |
| Dependencies | P1-03, P1-04 |
| Complexity | M |
| Risk | med |
| Acceptance | halt during a 3-worker fixture: no new admission, workers cancelled, affected tasks blocked, approval event present |
| Tests | fault-injection test |
| Backward compatibility | additive |
| Rollback | config off |
| Owner approval needed | yes - adds a global stop control |
| Owner | core maintainer |


## P2 - Verifier gate and evidence

### P2-01 gate run: executed gates with captured exit codes

| Field | Content |
|---|---|
| Objective | Gate definitions in .rcode/config.yaml (id, argv, cwd, timeout_s, required_for, parser); `rcode-tools gate run <id>` uses execFile (no shell), output cap, writes .rcode/evidence/<run>/<ts>-<gate>.json {argv,cwd,exit_code,signal,git_head,tree_dirty,stdout_tail_sha256,tail<=4KB,tool versions}; project-type defaults from references/project-types.yaml. |
| Reason (evidence) | SEC-01, SEC-05, SEC-10, docs/13 section 6 |
| Affected modules | rcode/bin/lib/gate.cjs (new), config schema |
| Dependencies | P1-01 |
| Complexity | M |
| Risk | med |
| Acceptance | failing command recorded with non-zero exit; timeout kills process tree; record immutable via hash chain in ledger |
| Tests | temp-repo tests with passing/failing/timeout commands |
| Backward compatibility | additive |
| Rollback | remove subcommand |
| Owner approval needed | yes - runs project commands (typecheck/build/test) as the user |
| Owner | core maintainer |

### P2-02 Evidence and policy path protection

| Field | Content |
|---|---|
| Objective | pre-edit hook becomes blocking for a denied set: .rcode/evidence/, .rcode/runs/, .git/, .claude/settings*.json, .env*; agents cannot write evidence or ledger files. |
| Reason (evidence) | SEC-09, SEC-01, docs/15 policy table |
| Affected modules | rcode/bin/rcode-hooks.cjs pre-edit, templates/settings-hooks.json |
| Dependencies | P2-01 |
| Complexity | S |
| Risk | med |
| Acceptance | Edit of evidence file by agent denied; ordinary edits unaffected |
| Tests | hook tests |
| Backward compatibility | denied set configurable |
| Rollback | revert |
| Owner approval needed | yes - first blocking Edit/Write policy |
| Owner | core maintainer |

### P2-03 Completion grant from evidence

| Field | Content |
|---|---|
| Objective | `phase complete` and `task complete` succeed only if every required_for gate has exit 0 at current HEAD with clean tree, VERIFICATION.md passed, falsification recorded by tool with distinct session id, and no unresolved human_needed (or a human `rcode-tools accept` record). Replaces the text stamp. |
| Reason (evidence) | SEC-02, SEC-07, SEC-08 |
| Affected modules | rcode/bin/lib/phase.cjs, gate.cjs, accept command |
| Dependencies | P0-02, P2-01, P2-02 |
| Complexity | M |
| Risk | med |
| Acceptance | stale HEAD or agent-written evidence rejected; spec Scenario D (agent says done, build fails) blocked in fixture |
| Tests | behavioural tests incl. the build-fails fixture |
| Backward compatibility | missing gate config -> allowed with unverified:true banner (honest degrade) |
| Rollback | config `workflow.completion_guard: interim` |
| Owner approval needed | yes |
| Owner | core maintainer |

### P2-04 Implement verify artifacts and key-links

| Field | Content |
|---|---|
| Objective | Deterministic exists/substantive/wired checks emitting JSON; verifier agent consumes them instead of grep loops. |
| Reason (evidence) | SEC-04, SEC-32 |
| Affected modules | rcode/bin/lib/verify.cjs |
| Dependencies | P0-10 |
| Complexity | M |
| Risk | low |
| Acceptance | fixtures: stub file flagged, orphan module flagged, wired module passes |
| Tests | unit tests |
| Backward compatibility | additive |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P2-05 Regression gate via gate config

| Field | Content |
|---|---|
| Objective | Replace jest//vitest guess with configured gates; empty list is not success. |
| Reason (evidence) | SEC-05 |
| Affected modules | rcode/workflows/execute-regression-gates.md, gate.cjs |
| Dependencies | P2-01 |
| Complexity | S |
| Risk | low |
| Acceptance | node --test and pnpm test projects detected through config |
| Tests | fixture projects |
| Backward compatibility | default detection retained |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P2-06 Mutation check on gates (honest-gate test)

| Field | Content |
|---|---|
| Objective | For each flagship workflow fixture, inject a known-bad change and assert the gate fails; guards against vacuous gates. |
| Reason (evidence) | SEC-01, RAES-11 |
| Affected modules | test/gates-mutation.test.cjs |
| Dependencies | P2-03 |
| Complexity | M |
| Risk | low |
| Acceptance | injected failure caught 100% of fixtures |
| Tests | the test itself |
| Backward compatibility | n/a |
| Rollback | delete test |
| Owner approval needed | no |
| Owner | core maintainer |


## P3 - Runtime adapters, Herdr, Project OS, agent specs

### P3-01 Task envelope and result contract

| Field | Content |
|---|---|
| Objective | task.json in / result.json out (schema_version, status, commits, summary_path, verification refs, usage?); adapter never infers success from terminal text. |
| Reason (evidence) | RT-03, RT-10, docs/09 section 4 |
| Affected modules | rcode/bin/lib/contracts.cjs (new), docs |
| Dependencies | P1-01 |
| Complexity | S |
| Risk | low |
| Acceptance | schema validated by zod in doctor; fixture workers produce valid/invalid results |
| Tests | contract tests |
| Backward compatibility | new |
| Rollback | remove |
| Owner approval needed | no |
| Owner | core maintainer |

### P3-02 RuntimeAdapter interface + local process adapter (default)

| Field | Content |
|---|---|
| Objective | discoverCapabilities/startTask/getState/collectArtifacts/cancelTask/recoverSession; local adapter spawns headless `claude -p --output-format stream-json` (explicit argv, explicit --model id, permission profile), exit code + result.json; `inline` adapter keeps today's Task() path. No provider failover on quota (maps to failed:rate_limited). |
| Reason (evidence) | RT-07, RT-10, RT-05, RAES-02 |
| Affected modules | rcode/bin/lib/runtime/{adapter,local,inline}.cjs (new) |
| Dependencies | P1-03, P3-01 |
| Complexity | L |
| Risk | high |
| Acceptance | scripted fake worker passes full lifecycle incl. kill and recover; real claude -p smoke test (owner-authorised, Sonnet 5.5) |
| Tests | adapter contract suite reused by every adapter |
| Backward compatibility | inline remains default |
| Rollback | config `runtime.adapter: inline` |
| Owner approval needed | yes - first code that launches agents; permission-profile defaults |
| Owner | core maintainer |

### P3-03 Herdr adapter (optional)

| Field | Content |
|---|---|
| Objective | Use `herdr agent start --kind`, `agent prompt --wait --timeout`, `agent wait`, `pane report-agent` from a Stop hook, and events.subscribe; capability discovery via `herdr status` + `herdr api schema`; version/protocol gate; integration-outdated warning; Herdr state is a liveness hint, completion comes from result.json; external-process-only integration (licence unverified). |
| Reason (evidence) | RT-01, RT-02, RT-04, RT-08, RT-09, RAES-06 |
| Affected modules | rcode/bin/lib/runtime/herdr.cjs (new), rcode-herdr-orchestration skill reduced to policy |
| Dependencies | P3-02 |
| Complexity | L |
| Risk | high |
| Acceptance | adapter contract suite passes against herdr 0.9.5 with a stub agent; unavailable herdr degrades to local adapter with a reason |
| Tests | contract suite |
| Backward compatibility | skill keeps send-text fallback for herdr < agent API |
| Rollback | config `runtime.adapter: local` |
| Owner approval needed | yes - new dependency on an external binary; licence check first |
| Owner | core maintainer |

### P3-04 Dashboard reads the ledger

| Field | Content |
|---|---|
| Objective | scanner/API expose /api/runs from events.jsonl (running, blocked, evidence, cost); looksBlocked heuristic demoted to hint; orchestrator PTY sessions register as runs. |
| Reason (evidence) | REPO-21, REPO-22, RAES-17, RAES-06 |
| Affected modules | server/lib/scanner.js, api.js, orchestrator.js |
| Dependencies | P1-01, P0-07 |
| Complexity | M |
| Risk | low |
| Acceptance | dashboard shows run timeline for a fixture ledger; no write endpoints added to dashboard.js |
| Tests | scanner unit tests |
| Backward compatibility | additive endpoints |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P3-05 Project OS adapter (optional, outbox-based)

| Field | Content |
|---|---|
| Objective | Tracker adapter interface (GitHub-sync pattern); Project OS via host MCP tools: task_next_and_start (claim) -> rcode plan with external_ref; outbound task_add_note, task_add_verification_evidence, task_finish only after rcode gates pass; task_verify left to human; idempotencyKey = hash(task_id, phase, step, content digest); APPROVAL_REQUIRED = park and report; outbox in .rcode/outbox.jsonl; changes_since cursor in state; default tracker none. |
| Reason (evidence) | RT-13, RT-14, RT-15 (5 tool schemas verified in this synthesis) |
| Affected modules | rcode/bin/lib/tracker/{adapter,projectos}.cjs (new), plan frontmatter external_ref |
| Dependencies | P1-01, P2-03 |
| Complexity | M |
| Risk | med |
| Acceptance | outbox replay is idempotent; Project OS unreachable never blocks local work; no tokens stored by rcode |
| Tests | adapter contract suite with fake MCP responses |
| Backward compatibility | off by default |
| Rollback | tracker: none |
| Owner approval needed | yes - writes to the owner's work system |
| Owner | owner + core maintainer |

### P3-06 Capability-based model/runtime selection

| Field | Content |
|---|---|
| Objective | AgentSpec model_tier + runtime requirements; one resolver for CLI and workflows; explicit model ids from config (owner policy Sonnet-only expressed as config, not code); no silent provider failover. |
| Reason (evidence) | RT-05, RAES-24, RT-12 |
| Affected modules | rcode/bin/lib/model-resolve.cjs, config |
| Dependencies | P0-09, P3-02 |
| Complexity | M |
| Risk | low |
| Acceptance | resolver table test for 46 agents x 4 profiles; policy allowlist rejects disallowed model ids |
| Tests | unit tests |
| Backward compatibility | profiles preserved |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P3-07 AgentSpec sidecar in team.yaml

| Field | Content |
|---|---|
| Objective | Add spec_version, model_tier, modes[], permissions{write,shell,spawn}, owns[], never[], routing{keywords,path_globs}, memory_scope; strict schema test; generate council-panel AGENT_IDS, VALID_OWNERS and classify-plan tables from it. |
| Reason (evidence) | RAES-21, RAES-25, RAES-27, RAES-28, RAES-29, RAES-19 |
| Affected modules | rcode/team.yaml, rcode/bin/lib/council-panel.cjs, tests |
| Dependencies | P0-09 |
| Complexity | M |
| Risk | med |
| Acceptance | one edit point per agent; classify-plan false positive (scripts/build.cjs) fixed |
| Tests | schema + parity tests |
| Backward compatibility | frontmatter unchanged (flat only) |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P3-08 Enforce agent permissions

| Field | Content |
|---|---|
| Objective | Hook denies write tools/paths and shell for agents whose spec says read-only; drop Bash from pure reviewers/auditors where feasible. |
| Reason (evidence) | RAES-26, SEC-28 |
| Affected modules | rcode/bin/rcode-hooks.cjs, agents |
| Dependencies | P3-07, P2-02 |
| Complexity | M |
| Risk | med |
| Acceptance | read-only agent cannot mutate files in fixture |
| Tests | hook tests |
| Backward compatibility | spec default permissive for unmigrated agents |
| Rollback | revert |
| Owner approval needed | yes |
| Owner | core maintainer |

### P3-09 Non-coding task kinds and validators

| Field | Content |
|---|---|
| Objective | Task `kind` (code/research/catalog/other) with result.json variants (structured data proposal + sources); validators as gate-like commands (schema validate, source URL fetch with captured status, price/field cross-check); outputs are *proposals* applied only after an approval event; paid-API calls behind cost_confirm and call budget via integration descriptors. |
| Reason (evidence) | Spec scenarios E, F; RT-14 (integration descriptor), doc 14 s3, SEC-33 |
| Affected modules | rcode/bin/lib/contracts.cjs, gate.cjs, workflows (research) |
| Dependencies | P3-01, P2-01 |
| Complexity | M |
| Risk | med |
| Acceptance | fixture research task with a dead source URL fails validation; valid proposal passes and awaits approval |
| Tests | validator unit tests |
| Backward compatibility | additive; code tasks unchanged |
| Rollback | kind defaults to code |
| Owner approval needed | yes - spends paid API calls |
| Owner | core maintainer |


## P4 - Product, OSS and ecosystem

### P4-01 Read-mostly local MCP server (stdio)

| Field | Content |
|---|---|
| Objective | Wrap run/state/phase/verification read ops and bounded writes; tiers per docs/14; no push/deploy/arbitrary shell. |
| Reason (evidence) | RT-14, RT-19, RAES-38 |
| Affected modules | rcode/mcp/ (new) over lib functions |
| Dependencies | P1-02 |
| Complexity | M |
| Risk | med |
| Acceptance | MCP client lists tools; read-only default |
| Tests | contract tests |
| Backward compatibility | additive |
| Rollback | remove package dir |
| Owner approval needed | yes - new interface |
| Owner | core maintainer |

### P4-02 Claude Code plugin packaging spike

| Field | Content |
|---|---|
| Objective | Time-boxed spike: ship skills/hooks/agents as plugin alongside installer; measure uninstall/migration burden removed. |
| Reason (evidence) | RT-25, docs/20 C14 |
| Affected modules | spike branch |
| Dependencies | P0-06 |
| Complexity | M |
| Risk | med |
| Acceptance | written go/no-go with measured file-copy burden |
| Tests | n/a |
| Backward compatibility | installer remains |
| Rollback | drop spike |
| Owner approval needed | yes |
| Owner | core maintainer |

### P4-03 Provider descriptors and honest support tiers

| Field | Content |
|---|---|
| Objective | Descriptor per IDE replaces switch; real .mdc conversion for Cursor; remove or implement Gemini; verify Codex subagent assumption; support-tier table in README. |
| Reason (evidence) | RAES-35, RAES-36, RAES-37, PROD-02, RT-06 |
| Affected modules | cli/lib/install-ide.cjs, README |
| Dependencies | P0-06 |
| Complexity | M |
| Risk | low |
| Acceptance | wizard offers only implemented targets |
| Tests | install-matrix tests |
| Backward compatibility | kept targets unchanged |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P4-04 Release hygiene and OSS compliance

| Field | Content |
|---|---|
| Objective | Regenerate README numbers and version from facts.cjs; unify repo URL; ship ATTRIBUTION.md in files with upstream MIT notices (owner/legal review); npm publish from CI with provenance gated on version==tag==README; fix stale CI allowlist. |
| Reason (evidence) | PROD-01, PROD-06, PROD-08, PROD-09, REPO-03, SEC-27 |
| Affected modules | README.md, package.json, .github/workflows/release.yml, ATTRIBUTION.md |
| Dependencies | - |
| Complexity | M |
| Risk | med |
| Acceptance | release dry-run on a tag in a fork produces provenance |
| Tests | release test |
| Backward compatibility | manual publish path retained until verified |
| Rollback | revert workflow |
| Owner approval needed | yes - touches .github/workflows and publishing |
| Owner | owner |

### P4-05 Mirror and naming drift

| Field | Content |
|---|---|
| Objective | Stop tracking .rcode/** and .cursor/** mirror (or gate drift in CI); one name per capability; retire rihal-*/raees-orchestrator residue; generate SKILLS_INDEX from frontmatter; trigger-collision lint. |
| Reason (evidence) | REPO-02, RAES-31, RAES-34, RAES-30, RAES-32 |
| Affected modules | repo layout, scripts/, tests |
| Dependencies | P0-00 |
| Complexity | M |
| Risk | med |
| Acceptance | CI fails on drift; no duplicate capability names |
| Tests | lint tests |
| Backward compatibility | git history retains files |
| Rollback | restore commit |
| Owner approval needed | yes - removes tracked files |
| Owner | core maintainer |

### P4-06 Memory write path in code

| Field | Content |
|---|---|
| Objective | `memory append`/`memory update` subcommands with section-level chunking, secret scan, single-writer application of agent-returned deltas; consolidate decision stores; one staleness threshold. |
| Reason (evidence) | MEM-01, MEM-08, MEM-10, MEM-04 |
| Affected modules | rcode/bin/lib/memory-*.cjs |
| Dependencies | P0-11, P0-01 |
| Complexity | M |
| Risk | low |
| Acceptance | parallel agents return deltas, orchestrator applies serially |
| Tests | unit tests |
| Backward compatibility | files unchanged in format |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P4-07 Benchmark harness (needs authorization)

| Field | Content |
|---|---|
| Objective | Implement docs/27 protocol B1-B4 (no LLM) first; B5 LLM runs only with explicit owner authorization and Sonnet-family models. |
| Reason (evidence) | docs/27 |
| Affected modules | benchmarks/ |
| Dependencies | P1-03, P2-03 |
| Complexity | M |
| Risk | low |
| Acceptance | B1-B4 reproducible by one command |
| Tests | n/a |
| Backward compatibility | n/a |
| Rollback | remove dir |
| Owner approval needed | yes - B5 spends tokens |
| Owner | owner |

### P4-08 Extension seams

| Field | Content |
|---|---|
| Objective | Integration descriptor (roles -> mcp tool prefix / binary), configurable module search path, .rcode/plugins/<id> protected from sweep; no marketplace, no SDK package. |
| Reason (evidence) | RT-17, RT-21, RT-24, RT-26, docs/18 |
| Affected modules | install-plan.cjs, config |
| Dependencies | P3-02 |
| Complexity | M |
| Risk | med |
| Acceptance | third-party module installs without editing the package |
| Tests | install tests |
| Backward compatibility | existing modules unchanged |
| Rollback | revert |
| Owner approval needed | no |
| Owner | core maintainer |

### P4-09 Multi-project queue index and global capacity

| Field | Content |
|---|---|
| Objective | A per-user index (~/.rcode/queue.jsonl, append-only) of projects/tasks with priority, owner, dependency and approval state; global max_parallel across projects; each project keeps its own ledger; Project OS work queue as optional source via tracker adapter. |
| Reason (evidence) | Spec scenario B; RAES-13, RT-14 |
| Affected modules | rcode/bin/lib/queue-index.cjs (new), scheduler.cjs |
| Dependencies | P1-04, P3-05 |
| Complexity | L |
| Risk | med |
| Acceptance | 20-project fixture: ready/blocked/approval states correct; capacity never exceeded; per-project state intact after kill -9 |
| Tests | queue fold tests |
| Backward compatibility | additive |
| Rollback | delete index |
| Owner approval needed | yes - cross-project state under ~/.rcode |
| Owner | core maintainer |

