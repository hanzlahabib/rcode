# Orchestration validation

## Verified by tests (isolated fixtures, real git where relevant)
- **Ledger**: append-only JSONL, torn-tail tolerant, CRLF/LF identical, 10k-event fold within budget (`run-ledger`, `cross-platform-inputs`).
- **Claims and leases**: write-then-`link` claims; an unreadable fresh claim counts as held (fixed a real race; 600 stress trials clean); heartbeat, expiry, fencing nonce, recover, requeue, quarantine, halt/resume (`run-ledger`, `m2-evidence-gated-run`).
- **Completion**: a worker can only become `reported`/`failed`/`blocked`; `task_verified` needs gates green at the current clean HEAD, same task+attempt, intact evidence hash (`m2-evidence-gated-run`).
- **Waves**: `computeWaves`/`assignWaves`/`admit`, claim overlap for globs and backslashes; `wave-merge` proves ancestry before removing a worktree (`scheduler-budget`, `wave-merge`, `wave-unification`).
- **Budget**: spawn ceiling enforced by the real PreToolUse `task-gate` (L0/L1/L2/L3 = 0/1/6/12 agents, proven through the hook, `dispatch`).
- **Adapters**: inline and Herdr behind one contract; crash leaves the lease to expire; Herdr uses structured `agent_status` (`runtime-contract`, `runtime-herdr`).

## Verified live
- **Shadow mode** on a disposable project: one real `/rcode-execute 1`, 2 comparisons, 2 agreed, 0 diverged (SHADOW-MODE-RESULTS.md). Cost about 425k tokens, 6 agents. The second verifier refuted the first, so the phase stayed `executing`: the gate behaved as designed.
- Herdr capability probe against the real CLI (INTEGRATION-COMPATIBILITY.md).

## Not validated
- The orchestrator does not yet drive a real workflow end to end; it ran in shadow only, so the shipped execute path still uses the existing scheduler.
- Herdr launch, dispatch, cancel, interrupted-session recovery, timeouts and concurrency limits live.
- Recovery after killing a real agent mid-task (only simulated lease expiry in tests).
- State.json as a projection of the ledger (P1-08) and run budgets beyond spawn count (P1-07).
