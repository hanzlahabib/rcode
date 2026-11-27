# Security validation

Evidence is automated tests in `test/` (all passing in the full suite, run 2026-11-27 on Linux/WSL2). Several gates were mutation-checked (gate disabled, test fails) to show the tests are not vacuous: completion guard, backup-before-overwrite, dashboard Host guard.

| Control | Test file(s) | What is proven |
|---|---|---|
| Argv-level bash guard (no regex bypass) | `bash-guard-corpus` (49 block / 32 allow) | Quoting, env prefixes, wrappers, `--no-verify`, force push, `rm -rf` variants |
| Push approval bound to branch+HEAD+expiry, single use; git pre-push hook | `pre-push-install`, `bash-guard-corpus` | A token cannot be reused or moved to another commit |
| No shell-string sinks | `no-shell-string-sinks` | Lint blocks `execSync` template literals; four sinks removed |
| Protected paths (symlink-aware) blocking in pre-edit | `protected-paths`, `pre-edit-protected` | Evidence/ledger/approvals/.git/env/settings cannot be written via edit tools, including through symlinks |
| Completion guard | `completion-guard`, `m2-evidence-gated-run` | Completion needs evidence at current clean HEAD; worker "reported" never becomes verified |
| Gate runner | `m2-evidence-gated-run` | argv only, approved by pinned sha256, timeout kills the process group, write-once evidence with hash |
| Lease/claim races | `run-ledger`, stress trials (600 clean) | O_EXCL/link claims, fencing, torn-tail safe ledger |
| Memory untrusted-data fence + secret redaction | `memory-trust-fence` | Memory text cannot act as instructions; secrets redacted on read and write |
| Installer safety | `installer-safety`, `uninstall-codex-antigravity` | Backup before overwrite, only-pristine sweep, uninstall leaves user content byte-identical |
| Dashboard | `dashboard-hardening` | Loopback Host allowlist (rebinding refused), view-only default, `acceptEdits` not bypass, GET/HEAD only incl. `/api/exec-policy` |
| MCP server read-only | `rcode-mcp` + one live Claude Code call | Only 3 read tools exposed |
| Integration credentials | `tracker-outbox`, `runtime-herdr` | Outbox kinds allow-listed (no verify/approve/close); task text never reaches argv or a prompt |

## Not claimed
- Tamper-PROOF evidence: same-UID processes can forge `.rcode/` files (see KNOWN-LIMITATIONS.md).
- Shell-level protection beyond the Bash tool matcher, or any PowerShell/cmd parsing.
- A third-party penetration test; none was done. No secret was stored in any artifact produced here.
