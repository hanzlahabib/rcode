# Cross-platform status

**Verified platform: Linux under WSL2 only.** WSL is not native Windows; nothing here is native Windows or macOS validation.

## Verified (deterministic, on any host)
- Router, scheduler claim overlap and prompt-fact extraction treat backslash paths exactly like forward-slash paths (`test/cross-platform-inputs.test.cjs`). A real Windows path in a prompt now yields a precise level (L0/L1) instead of the conservative unknown-scope L2, and stray `\n`/`\t` escapes never become fake paths.
- Plan lint, completion-guard frontmatter and the run-ledger parser give identical results for CRLF and LF files.
- The gate runner's process-group kill and `detached` flag are guarded for `win32`; no new module uses `shell: true`, `execSync`, `/dev/null`, a hard-coded `/tmp`, or `sleep` (the state lock waits with `Atomics.wait`).
- Locks and claims use `O_EXCL`/`link`/`rename`, which Node maps to Windows equivalents; lock liveness uses `process.kill(pid, 0)`.

## Known hazards (not fixed, need a Windows run to confirm)
1. **Hook commands are POSIX `sh -c` snippets** in `rcode/templates/settings-hooks.json`. They work where Claude Code runs hooks through Git Bash; they will not work under bare `cmd.exe`/PowerShell. Needs a Windows run.
2. **Case-insensitive paths**: containment checks compare real paths with `startsWith(base + path.sep)`; on Windows a drive-letter or directory case mismatch could cause a false "escapes the project" refusal (it fails closed, so safe but possibly annoying).
3. **Test suite assumptions**: several tests create fake executables with a `#!/usr/bin/env node` shebang and `chmod`, and shell out to POSIX tools. They would fail on a native Windows runner even where the product works. They need a `process.platform === 'win32'` skip or a `.cmd` shim.
4. **bash-guard** models POSIX shell syntax (it protects the Bash tool, which on Windows is Git Bash). A PowerShell/cmd command string is not parsed by it.
5. **Symlinks**: creating them needs privilege on Windows; the symlink tests would be skipped or fail there.
6. **Installer/uninstall** was exercised only against POSIX home directories (`HOME`); `USERPROFILE`-only environments are not covered beyond the existing `homedir()` helper.

## Not done, and why
- **A Windows CI matrix.** Adding a runner means editing `.github/workflows/*`, a protected surface in this repository. The proposed change is recorded here instead of applied: add `windows-latest` (and `macos-latest`) to the `test.yml` OS matrix, run `node --test` with the skip guards from hazard 3, and treat hazards 1-2 as the first expected failures.
- **Native Windows/macOS test runs.** No such environment was available; none is claimed.
