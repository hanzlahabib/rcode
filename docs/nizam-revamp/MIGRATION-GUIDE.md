# Migration guide

For users of the existing `@hanzlaa/rcode` install.

## What changes on upgrade
- Phase completion now needs VERIFICATION `status: passed` AND `falsification: upheld|human-accepted`, or an explicit `--unverified`.
- `rcode-tools commit` refuses protected branches.
- `git push` through the agent needs `approve-push` (bound to branch, HEAD and expiry, single use) and a git pre-push hook is installed. `RCODE_PUSH_OK=1` stops working unless `hooks.bash_guard.legacy_token: true`.
- Prompts are routed to a dispatch level (L0-L3) that caps agent spawns; explicit `/rcode-*` commands clear it.
- Edit tools cannot write evidence, run ledger, approvals, `.git`, env or settings files.
- Large unbounded file reads are blocked (read-guard).
- Dashboard is view-only by default and agents launch with `acceptEdits`, not permission bypass; a clean process exit is shown as `reported`, not `done`.
- Installer backs up overwritten files to `.rcode/backups/<stamp>/` and only sweeps pristine stale files.

## New runtime files (safe to delete)
`.rcode/runs/`, `.rcode/evidence/`, `.rcode/gates.json`, `.rcode/gates.approved`, `.rcode/approvals/`, `.rcode/dispatch/`, `.rcode/consent-events.jsonl`, `.rcode/state.json.bak`. `.rcode/HANDOFF.json` replaces `.planning/HANDOFF.json` (the legacy file is still read for one release).

## Steps
1. Upgrade and re-run install (project installs back up first).
2. Review `.rcode/gates.json` if you want evidence-backed completion, then `rcode-tools gate approve`.
3. Add any off-switch from ROLLBACK-GUIDE.md you are not ready to adopt.

Not migrated: the `.nizam/` directory and the `nizam` name.
