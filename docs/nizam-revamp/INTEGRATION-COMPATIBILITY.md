# Integration compatibility (what was verified live, and what was not)

All three integrations are optional; none is required for local engineering workflows. Verified 2026-11-27 on Linux/WSL2.

| Integration | Verified live | Not verified | Support tier |
|---|---|---|---|
| **MCP (rcode-mcp server)** | Claude Code 2.1.332 connected over stdio (`status: connected`), listed exactly 3 read-only tools, and the model called `rcode_route` and received the correct `L3` for an auth path (one real call, ~$0.037 notional) | Other hosts; long sessions; `rcode_run_status` / `rcode_gate_list` via a live client (covered by scripted-client tests) | **Supported (read-only)** |
| **Herdr 0.9.5** | The adapter's capability probe against the real CLI: `agent prompt/wait/get` present, no `send-keys` used. The real `agent get` JSON shape (`result.agent.agent_status`) was read and the adapter fixed to use it | Agent launch, task dispatch, result collection, cancellation, interrupted-session recovery, timeout and concurrency limits | **Experimental (contract + capability probe only)** |
| **Project OS** | Identity discovery (`agent_whoami`): capability version 2026-09, the connection's role/scopes/limits, and the schemas of the read tools. No project data was read beyond that and **no write was made** | Any write path (claim, progress, evidence), the durable outbox against the real service, retry/approval-required handling | **Experimental (mock-tested outbox; no live client written)** |

## Findings that change the design
1. **This Project OS connection is `AUTONOMOUS`**: writes apply immediately with no approval, and its scopes include create, update, assign, verify and complete. That makes the outbox allow-list (claim / progress / evidence_note only; verify, approve and close can never be queued) a real safeguard rather than a formality. Any live write needs separate owner authorization.
2. **Mapping of outbox kinds to the real tool surface** (names observed in the tool list; not exercised): `claim` -> `work_start` / `task_next_and_start`; `progress` -> `task_add_note`; `evidence_note` -> `task_add_evidence`. `task_verify`, `task_finish` and `task_complete` exist and must stay human-only.
3. **Herdr adapter bug found by looking at the real CLI**: blocked detection used a word match over the whole `agent get` output, so a pane *title* containing "blocked" could be misread. It now reads the structured `agent_status` field (regression test added).

## Why Herdr launch/dispatch/cancel/recovery were not run
The live Herdr session already hosts many active agent panes belonging to other work, and this machine has a documented memory ceiling (about 20 concurrent Claude panes OOM-killed background tasks). Starting another pane would risk that live work for evidence the contract tests already cover. It is parked as externally blocked: run it in a quiet Herdr session, or on a separate Herdr `--session`.

## Contract guarantees (tested)
Versioned task envelope; a worker's outcome can only become `reported`/`failed`/`blocked` (never `done`/`verified`); a missing or invalid result file fails closed; an adapter crash leaves the lease to expire for recovery; task text never reaches a prompt or argv; credentials are never stored by the adapters.
