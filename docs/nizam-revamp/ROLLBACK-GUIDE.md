# Rollback guide

Everything below is local to this branch; nothing is released. Each new default has an off-switch in `.rcode/config.yaml` (or an env var). Switch names are the ones the code reads.

| New default | Switch to restore old behaviour | Notes |
|---|---|---|
| Phase completion needs VERIFICATION `passed` + falsification | `workflow.completion_guard: off` | Or per call `--unverified` (recorded as `unverified: true`). |
| Push needs `approve-push` bound to branch+HEAD | `hooks.bash_guard.legacy_token: true` re-enables `RCODE_PUSH_OK=1` | Weaker: the token is not bound to a commit. |
| Protected-path blocking in pre-edit | `hooks.pre_edit.protect_paths: off` | Evidence/ledger/approval files become editable by agents again. |
| Dispatch levels + spawn budget | `hooks.dispatch: off` | `hooks.prompt_nudge: off` silences the injected text only, NOT the spawn gate. |
| Read guard (>128 KiB unbounded reads) | `hooks.read_guard: off` | Fails open on any error. |
| Dashboard view-only | `dashboard.view_only: false` or `VIEW_ONLY=0` | Opt-in to launching agents; permission mode defaults to `acceptEdits`, bypass only by explicit config. |
| Code review gate in autonomous | `workflow.code_review_enabled: false` | |
| Legacy brain-unverified import | `RCODE_BRAIN_ALLOW_UNVERIFIED=1` | Existing switch. |

## Removing the framework's installed files
`rcode uninstall` (add `--purge` to also remove `.rcode/` and `.planning/`). It removes only files the installer owns and leaves user hooks, `AGENTS.md`, own skills and unrelated `~/.rcode` data byte-for-byte (tests: `uninstall-codex-antigravity`, `installer-safety`). Project installs back up overwritten files to `.rcode/backups/<stamp>/` first.

## Undoing local work
All work is unpushed commits on `nizam/rearchitecture-20261127`; `git reset`/branch deletion discards it. Files created at runtime and safe to delete: `.rcode/runs/`, `.rcode/evidence/`, `.rcode/gates.json`, `.rcode/gates.approved`, `.rcode/approvals/`, `.rcode/dispatch/`, `.rcode/consent-events.jsonl`, `.rcode/state.json.bak`.

## Not covered
A global (`--global`) install is not backed up before overwrite the way project installs are.

## Revert the lean default profile

`rcode install --profile minimal` (project or `--global`) restores the previous default listing (40 commands, 19 agents); `--profile full` restores everything. The profile is persisted as `profile:` in `.rcode/_config/manifest.yaml`, so a re-install or `update` keeps whatever you chose. Existing installs are never shrunk by an upgrade: a manifest with `profile: minimal` (or no `profile:` key, treated as full) stays as is.
