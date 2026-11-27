# Release report — Nizam revamp, run r1

Branch `nizam/rearchitecture-20261127`, base `origin/main` 219ae600 (4.19.1+), local commits (see `git log origin/main..HEAD`), nothing pushed or published. Evidence: `TEST-EVIDENCE.json`; per-ID status: `EXECUTION-LEDGER.json`.

## What was delivered (verified by tests)
- M1 safety/correctness: state lock (2/12 -> 12/12), completion guard, handoff resolver, argv-level bash-guard + bound push approval, protected-branch commits, shell-sink removal (4 sinks, two fed by agent-written text), resolver/agent-id fix, dead gates repaired or loud, memory fenced + secret-redacted.
- M2 evidence-gated execution: append-only ledger, leases/fencing/recovery, gate runner, completion grant, `run`/`gate` JSON CLI. Fixture proves "agent says done, build fails" is blocked, stale/tampered/forged evidence refused, kill -9 recovered.
- M3 (partial): doctor findings, provider usage reader, deterministic advisory router.
- M4: scheduler/budget cores, wave preflight/merge/cleanup, halt/quarantine/requeue, verify artifacts/key-links, and an end-to-end 4-module project-build fixture (ordering, caps, resource serialization, refused-and-retried worker, crash recovery). M5 (partial): runtime contract, `nizamify` alias, third-party notices for the 26 inlined packages.
Tests: 966 -> 1398 (+432). P2-02 blocking pre-edit hook implemented (edit tools only). P0-07 (dashboard hardening) is implemented and tested against temporary servers. P0-06 (installer/uninstall safety) is now implemented and tested in isolated fixtures only. The 2 remaining failures are environmental and pre-existing (see TEST-EVIDENCE.json): one needs node_modules (absent by design in the worktree), one reads the owner's real ~/.claude/skills.

## What was NOT delivered
No measured efficiency gain: fixed-context budget is byte-identical before/after (see `MEASUREMENT.json`). Also built since: Herdr adapter and Project OS outbox (fake-client contract tests only), read-only dashboard runs view, read-only MCP server (scripted client), protected-path policy library. Not built: live validation of Herdr/Project OS/MCP, state-as-projection (P1-08: only a read-only checker exists; this repo's own state.json shows 25 legacy-unverified complete phases and 1 non-canonical status), router wiring into dispatch, shadow mode in the real workflows (P1-05), live validation of any host behavior. The ported-skills licence text still needs checking against upstream. Roughly 40 of the 70 source IDs are touched; the rest are NOT_STARTED, not rejected.

## Honest caveats
- Evidence/ledger are tamper-evident, not tamper-proof (same-UID).
- The pre-push git hook exists as `rcode-hooks pre-push` but nothing installs it; until then the guard is the Claude Code hook only.
- Hook payload fields for usage were not validated against a live Claude Code session; the transcript reader was tested on synthetic fixtures.
- A lease race (empty claim file read as stale and stolen) slipped past the first 50-trial test and was caught by a later full-suite run; fixed with an atomic write-then-link claim (600 stress trials clean) plus a deterministic regression test. Two further regressions were introduced and fixed: `handoff` command shadowing (04b15744) and a `runtime/` subfolder breaking flat lib copies (fb8666ac); both now have tests.

## GO / NO-GO
| Decision | Call | Why |
|---|---|---|
| Local review of this branch | GO | isolated, scoped commits, deterministic tests, owner tree unchanged |
| Merge to main | NO-GO | default-behaviour changes need owner approval (D-3, D-4); full-build fixture and installer work outstanding |
| Public npm/GitHub release under a Nizam name | NO-GO | name unresolved, notices/OSS work not done, no remote action authorized |
| Performance marketing | NO-GO | no provider-level measurement exists |
| "Autonomous runtime" claim | NO-GO | adapters beyond the inline contract are not built or validated live |

## Owner decisions, by impact
1. Approve default-on completion guard and retired `RCODE_PUSH_OK` (changes behaviour for every user).
2. Approve installer/uninstall work (P0-06) and registering the pre-push hook; approve dashboard defaults (P0-07).
3. Approve the blocking pre-edit policy for `.rcode/evidence|runs|approvals` (P2-02).
4. Authorize the 6-run model pilot to get real token numbers.
5. Choose the package name (`nizamify`/`nizam-cli`/`nizamkit`) and release the `nizam` request outcome.
6. Say whether to continue with M4 full-project fixture, then adapters.
