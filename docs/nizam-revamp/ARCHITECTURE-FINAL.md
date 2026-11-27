# Architecture as built

Local, Node CommonJS, stdlib only, flat modules in `rcode/bin/lib/` (mirrored to `.rcode/bin/`). No daemon, no database, no model calls inside the library.

Pipeline: prompt -> `prompt-facts` -> `route` (pure, fail-closed risk floor) -> `dispatch` (L0-L3 playbook, state in `.rcode/dispatch/current.json`) -> PreToolUse `task-gate` enforces the agent budget. Execution: `run-ledger` (append-only JSONL) + `run-lease` (claims, leases, fencing, recovery, quarantine) + `scheduler`/`budget` (waves, admission) + runtime adapters (`runtime-inline`, `runtime-herdr`) -> worker `reported` -> `gate-runner` (approved argv, write-once evidence) -> `completion` grant -> `task_verified`. `wave-merge` merges worktrees with ancestry proof. `shadow` compares the old scheduler with the orchestrator without changing behaviour.

Safety layer: `state-io` (lock), `completion-guard`, `bash-policy`, `push-approval`, `protected-paths`, `read-guard`, `secret-scan`, memory trust envelope. Surfaces: `rcode-tools run|gate|wave|route|dispatch|plan lint|state check`, read-only MCP server (`rcode-mcp.cjs`), view-only dashboard (`/api/runs`, `/api/exec-policy`), `doctor --tokens`, `scripts/benchmark-pilot.cjs`, `scripts/token-budget.cjs`, `scripts/mirror-drift.cjs`.

Trust model and limits: KNOWN-LIMITATIONS.md. Per-requirement status: COMPLETION-MATRIX.json. This supersedes the "Not built" list in ARCHITECTURE.md, which predates the MCP server, Herdr adapter, outbox, dashboard views, installer changes and blocking pre-edit.
