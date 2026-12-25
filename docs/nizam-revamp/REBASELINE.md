# Re-baseline (P0-00)

- Date: 2026-11-27. Base: local `origin/main` 219ae600 (package 4.19.1). Owner checkout `fix/first-run` c017a1f7 is an ancestor of it (0 ahead, 53 behind); it was not touched.
- Scope limit: no network fetch; `origin/main` is the local remote-tracking ref and may be stale.
- Baseline suite on the clean base (deps installed outside the worktree from the pinned lockfile, `--ignore-scripts`): 966 tests, 964 pass, 2 pre-existing failures (`install-shared resolves the package root from inside a bundle`, `skill description over-budget count does not exceed baseline`). Both unrelated to this work.

| Finding | Status on origin/main | Evidence |
|---|---|---|
| MEM-13 state lost updates | STILL_PRESENT -> fixed (P0-01) | 2/12 persisted before; 12/12 after (`test/state-writer-concurrency.test.cjs`) |
| SEC-02 completion without VERIFICATION | STILL_PRESENT -> fixed (P0-02) | three paths shared one guard (`test/completion-guard.test.cjs`) |
| MEM-11/RAES-54 handoff path mismatch | STILL_PRESENT -> fixed (P0-03) | resolver + distinct pre-compact file |
| SEC-22 `git -C . push` bypass | STILL_PRESENT -> fixed (P0-04) | 99-case corpus |
| SEC-23 /rcode-ship pushes unapproved | STILL_PRESENT -> fixed (P0-04) | ship.md asks, approval bound to branch+sha |
| SEC-03 commit helper no branch check | STILL_PRESENT -> fixed (P0-05) | `test/commit-protected-branch.test.cjs` |
| SEC-25 shell-string sinks | STILL_PRESENT -> fixed (P0-08), 4 sinks | lint test |
| RAES-24 resolver / quality profile | STILL_PRESENT -> fixed (P0-09) | quality now differentiates |
| RAES-22 stem/name/team parity | ALREADY_FIXED_VERIFIED | existing parity tests + new strict resolver test |
| RAES-04 rm-before-test dead detector | STILL_PRESENT -> fixed (P0-10) | ordering test |
| RT-02 Herdr structured API unused | UNVERIFIED this run (no live Herdr session authorised) | deferred to adapter work |
| SEC-24 dashboard Host/Origin/skip-permissions | NOT_VERIFIED, not started | needs owner approval (P0-07) |
| REPO-05/06/07 installer residue | NOT_VERIFIED, not started | needs owner approval (P0-06) |

Numbers are from this run's actual test output; audit line numbers refer to older refs.
