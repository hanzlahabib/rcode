# Known limitations

## The primary efficiency goal is not met
Measured (n=1 per cell, six real runs, Sonnet 5.5, subscription): either framework adds about +11k tokens (+19%, about +40-45% notional cost) to a trivial task versus native Claude Code, and router dispatch did not reduce it. A real `/rcode-execute` on a disposable phase cost about 425k tokens with 6 agents. Cause (installed fixed context) is understood but not bisected; that needs ablation runs beyond the authorised six. Six runs are not statistically conclusive.

## Trust model
Evidence, ledger, approvals and gate pinning are tamper-EVIDENT, not tamper-proof: any process running as the same user can forge them. The pre-edit hook guards the edit tools only, not arbitrary shell. Hooks can be absent or bypassed by the host.

## Not validated live
- Herdr launch, dispatch, result collection, cancel and recovery (only the capability probe ran).
- Project OS writes (the connection is autonomous; no write was authorised or made). Only the outbox with a fake client and read-only discovery.
- Native Windows and macOS (Linux/WSL2 only). See CROSS-PLATFORM-STATUS.md.
- The dashboard execution-policy card was served by the real server but not viewed in a browser.
- Gemini CLI install is unimplemented upstream.

## Not built / partial
See COMPLETION-MATRIX.json for the per-requirement status: open items include state.json as a projection (P1-08), run budgets in code beyond the spawn cap (P1-07/OPT-13), context index and memory-retrieval upgrades (OPT-14/15), hook multiplexer (OPT-18), executor boilerplate move (OPT-07/08), parallel verifier+falsifier (OPT-10), `verify run` (OPT-11), AgentSpec/permissions enforcement (P3-06..08), plugin packaging spike (P4-02), multi-project queue (P4-09).

## Tests
Two environmental failures in the full suite, neither weakened: `install-shared resolves the package root from inside a bundle` needs `node_modules` (absent in the worktree by design; passes with deps installed) and `skill description over-budget` reads the owner's real `~/.claude/skills` (passes with an empty HOME).

## Naming
The npm name `nizam` is owned by someone else; no package was published. `nizamify` exists only as a bin alias. The `.nizam/` directory migration was not done.

## Repo rules honoured instead of changed
`.github/workflows` (Windows CI matrix) and the dashboard's no-write-endpoint rule were not modified; proposed changes are recorded, not applied.
