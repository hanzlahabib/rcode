# Release report — Nizam revamp, run r1

Branch `nizam/rearchitecture-20261127`, base `origin/main` 219ae600 (4.19.1+), local commits (see `git log origin/main..HEAD`), nothing pushed or published. Evidence: `TEST-EVIDENCE.json`; per-ID status: `EXECUTION-LEDGER.json`.

## What was delivered (verified by tests)
- M1 safety/correctness (all implemented in the branch; installer/uninstall, dashboard and hook changes exercised ONLY in temporary fixtures, never on a live install): state lock (2/12 -> 12/12), completion guard, handoff resolver, argv-level bash-guard + bound push approval, protected-branch commits, shell-sink removal (4 sinks, two fed by agent-written text), resolver/agent-id fix, dead gates repaired or loud, memory fenced + secret-redacted, installer backup-before-overwrite / hash-gated sweep / uninstall that reverses its own edits / global install lock (P0-06), dashboard view-only default + Host allowlist + permission mode + `reported` not `done` (P0-07), blocking pre-edit hook for evidence/ledger/approval/host-config paths (P2-02), git pre-push approval hook registered by the installer.
- M2 evidence-gated execution: append-only ledger, leases/fencing/recovery, gate runner, completion grant, `run`/`gate` JSON CLI. Fixture proves "agent says done, build fails" is blocked, stale/tampered/forged evidence refused, kill -9 recovered.
- M3 (partial): doctor findings, provider usage reader, deterministic advisory router.
- M4: scheduler/budget cores, wave preflight/merge/cleanup, halt/quarantine/requeue, verify artifacts/key-links, and an end-to-end 4-module project-build fixture (ordering, caps, resource serialization, refused-and-retried worker, crash recovery). M5 (partial): runtime contract, `nizamify` alias, third-party notices for the 26 inlined packages.
Tests: 966 -> 1413 (+447). The 2 remaining failures are environmental and pre-existing (see TEST-EVIDENCE.json): one needs node_modules (absent by design in the worktree), one reads the owner's real ~/.claude/skills.

## What was NOT delivered
No measured efficiency gain: fixed-context budget is byte-identical before/after (see `MEASUREMENT.json`). Also built since: Herdr adapter and Project OS outbox (fake-client contract tests only), read-only dashboard runs view, read-only MCP server (scripted client), protected-path policy library. Not built: the dashboard UI control to opt in to running agents, covering a Bash write to protected paths (the pre-edit hook guards edit tools only), ~/.codex and ~/.gemini global files in uninstall, Windows, live validation of Herdr/Project OS/MCP, state-as-projection (P1-08: only a read-only checker exists; this repo's own state.json shows 25 legacy-unverified complete phases and 1 non-canonical status), router wiring into dispatch, shadow mode in the real workflows (P1-05), live validation of any host behavior. The ported-skills licence text was compared with upstream (matches; byte-exact diff not done). Roughly 40 of the 70 source IDs are touched; the rest are NOT_STARTED, not rejected.

## Honest caveats
- Evidence/ledger are tamper-evident, not tamper-proof (same-UID).
- Hook payload fields for usage were not validated against a live Claude Code session; the transcript reader was tested on synthetic fixtures.
- A lease race (empty claim file read as stale and stolen) slipped past the first 50-trial test and was caught by a later full-suite run; fixed with an atomic write-then-link claim (600 stress trials clean) plus a deterministic regression test. Two further regressions were introduced and fixed: `handoff` command shadowing (04b15744) and a `runtime/` subfolder breaking flat lib copies (fb8666ac); both now have tests.

## Update after the owner authorisation (router-driven dispatch and the six-run pilot)

- **Router-driven dispatch is built** (`lib/dispatch.cjs`, prompt-router + `task-gate` hooks, plan/execute/do workflow gates). The level now drives behaviour and is enforced: a naive 12-agent ceremony is gated to 0/1/6/12 spawns for L0/L1/L2/L3 through the real hook (`test/dispatch.test.cjs`). Live validation in a real session is still pending.
- **Real measurement exists now** (`PERFORMANCE-RESULTS.md`, `BENCHMARK-RAW.jsonl`, six runs, n=1 per cell, not conclusive). **The primary efficiency objective is NOT met:** either framework adds about 11k tokens (+19%, about +40-45% notional cost) to a trivial task over the bare host, and dispatch does not reduce that fixed overhead. The chars/4 static estimator understates the real cost about 5x. Closing this gap needs an ablation beyond the six authorised runs.
- Merge and public release remain NO-GO. Completion matrix: `COMPLETION-MATRIX.json` (29 verified, 3 live-validation-pending, 14 partial, 24 not started).

## GO / NO-GO
| Decision | Call | Why |
|---|---|---|
| Local review of this branch | GO | isolated, scoped commits, deterministic tests, owner tree unchanged |
| Merge to main | NO-GO | several default-behaviour changes (D-3, D-4, view-only default, blocking hooks, installer/uninstall behaviour) need owner review; shadow-mode data and live validation outstanding |
| Public npm/GitHub release under a Nizam name | NO-GO | name unresolved, notices/OSS work not done, no remote action authorized |
| Performance marketing | NO-GO | no provider-level measurement exists |
| "Autonomous runtime" claim | NO-GO | adapters beyond the inline contract are not built or validated live |

## Owner decisions, by impact
1. Review and accept (or amend) the behaviour changes this branch makes by default, all implemented and tested in fixtures but never applied to a live install: completion guard on; `RCODE_PUSH_OK` retired and every push needing `approve-push` (git pre-push + bash-guard); backups under `.rcode/backups`; uninstall editing `settings.json`/`CLAUDE.md`; dashboard view-only by default and `--permission-mode acceptEdits`; blocking pre-edit hook.
2. Decide the rollout: these touch installs on user machines, so decide whether to ship behind the documented rollback switches (`workflow.completion_guard`, `hooks.bash_guard.legacy_token`, `hooks.pre_edit.protect_paths`, `dashboard.view_only`, `dashboard.permission_mode`) for one release.
3. Authorize the 6-run model pilot to get real token numbers.
4. Choose the package name (`nizamify`/`nizam-cli`/`nizamkit`) and the outcome of the `nizam` request.
5. Optionally re-verify the ported-skills MIT notice byte-for-byte against the upstream LICENSE before a public release (the copyright line and MIT body already match).
6. Say whether to collect real shadow-mode divergence data on a live phase.

## Update 2026-11-28: efficiency ablation and lean default

- Ablation (6 real runs): agents and commands are ~80% of the framework's fixed ~11k-token overhead; hooks cost ~0. See PERFORMANCE-RESULTS.md.
- New `lean` install profile is the default; measured overhead fell from ~+11k (+19-20%) to ~+6k (+10-11%) tokens per trivial task (n = 1 per cell). **Native parity is still not reached.** Rollback: `--profile minimal`.
- Full suite: **1432 tests, 1432 pass, 0 fail** on two consecutive full runs. The two formerly environmental tests are hermetic (see KNOWN-LIMITATIONS.md). A dashboard orchestrator test that flaked in 2 of 4 full runs was root-caused (a fixed 800 ms sleep before the server listened, plus a random port that concurrent test files could collide on) and fixed with a readiness poll and an OS-assigned port. No assertion was weakened; mutation checks were run on the new and changed gates.
- New: `rcode-tools gate mutation-check` (P2-06) reports a gate that still passes on a deliberately broken tree as vacuous.
- Still parked (needs your explicit yes): push/PR/npm name, `.github/workflows` Windows matrix, dashboard write endpoint, `AGENTS.md`/`CLAUDE.md` edit. Rust: not adopted (overhead is context tokens, not CPU).
