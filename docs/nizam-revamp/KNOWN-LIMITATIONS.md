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
See COMPLETION-MATRIX.json for the per-requirement status: open items include state.json as a projection (P1-08), run budgets in code beyond the spawn cap (P1-07/OPT-13), context index and memory-retrieval upgrades (OPT-14/15), hook multiplexer (OPT-18), `verify run` (OPT-11), AgentSpec/permissions enforcement (P3-06..08), plugin packaging spike (P4-02), multi-project queue (P4-09).

OPT-07/08 (executor Task boilerplate → rcode-tools; execute-sprint core vs on-demand) are implemented with tests; live wave/checkpoint/tdd validation still pending.

OPT-10 (concurrent verifier+falsifier) is implemented in workflow text with isolation preserved; live parallel Task dispatch still pending.

## Tests
Previously two environment-dependent test failures; both resolved 2026-11-28 without weakening an assertion. `install-shared resolves the package root from inside a bundle` now passes `NODE_PATH` to esbuild (`nodePaths`), so a worktree without `node_modules` resolves deps the way node does. `skill description over-budget` was reading the owner's real `~/.claude/skills`; it now audits a throwaway full-profile install of this package and throws if that install fails (an earlier claim here that it "passes with an empty HOME" was wrong: it skipped vacuously). Making it real exposed that its 2026-04-30 cap of 100 chars contradicted the later 200-char token-diet cap (#1102) that 79 shipped skills are designed to; the cap is now 200, baseline 0, and a mutation (a 230-char description) fails both gates.

## Naming
The npm name `nizam` is owned by someone else; no package was published. `nizamify` exists only as a bin alias. The `.nizam/` directory migration was not done.

## Repo rules honoured instead of changed
`.github/workflows` (Windows CI matrix) and the dashboard's no-write-endpoint rule were not modified; proposed changes are recorded, not applied.
