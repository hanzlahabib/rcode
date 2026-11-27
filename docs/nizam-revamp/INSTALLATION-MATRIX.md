# Installation matrix

Verified by running the real CLI against isolated HOME and project directories (never the owner's real config).

| Target | Install | Uninstall | Evidence | Status |
|---|---|---|---|---|
| Claude Code (project) | yes, with backup-before-overwrite; registers hooks incl. pre-push, task-gate, read-guard | removes hooks, rule block, pre-push hook, skills/agents it owns | `installer-safety`, `pre-push-install`, benchmark fixture installs | Verified |
| Claude Code (global, `--global`) | takes the install lock; dry-run takes none | same remover | `installer-safety` | Verified; no backup for global edits |
| Codex (global) | skills, slash router hook appended next to user hooks | router hook and `rcode-*` skills removed; user hook, `AGENTS.md`, own skills untouched | `uninstall-codex-antigravity` | Verified |
| Antigravity (global) | skills + router hook in its settings | router hook removed; user settings intact | `uninstall-codex-antigravity` | Verified |
| Cursor / Windsurf / VS Code / Grok | pre-existing installer paths | pre-existing uninstall plan lists them | existing suite only; nothing new run live | Not re-validated here |
| Gemini CLI | prints "Gemini CLI install not yet implemented" and exits non-zero | nothing to remove | `uninstall-codex-antigravity` | Unimplemented upstream |

`--ide` takes a single value; run once per editor. Linux/WSL2 only; native Windows/macOS unverified.
