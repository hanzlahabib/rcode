# Architecture as implemented (branch nizam/rearchitecture-20261127)

Local, Node CommonJS, stdlib only, no daemon, no database, no model calls. Shipped as flat modules in `rcode/bin/lib/`.

```
developer / host coding agent
   |  route (advisory, pure, fail-closed)         lib/route.cjs
   |  doctor --tokens (read-only findings)        cli/lib/doctor-findings.cjs
   v
run ledger (append-only JSONL, torn-tail safe)    lib/run-ledger.cjs   .rcode/runs/<id>/events.jsonl
   | claims, leases, fencing, attempts, recover    lib/run-lease.cjs    .rcode/runs/<id>/claims/
   | ready-queue admission, waves, budgets         lib/scheduler.cjs, lib/budget.cjs
   | envelope + result contract, inline adapter     lib/runtime-contract.cjs, lib/runtime-inline.cjs
   v
worker reports  -> status `reported` only (never done)
   v
gate runner (approved argv, no shell, timeout kills tree)  lib/gate-runner.cjs  .rcode/evidence/
   v
completion grant (gates green at CURRENT clean HEAD, same task+attempt, evidence hash intact) lib/completion.cjs
   v
`task_verified`  (or `accepted_unverified`, a distinct human-audited state)
```

Safety layer: `state-io.cjs` (critical-section state lock), `completion-guard.cjs` (phase completion needs VERIFICATION + falsification), `bash-policy.cjs` + `push-approval.cjs` (argv-level guard, bound push approval), `handoff.cjs`, `memory-select.cjs` (data envelope + secret redaction).

CLI: `rcode-tools run|gate ...` (one JSON envelope, exit 0 only when ok), `route`, `session-handoff`, `doctor --tokens [--json] [--strict]`.

## Trust model
Same-user processes can forge files under `.rcode/`. Ledger, evidence and approvals are tamper-evident conventions, not OS-enforced isolation. A separately-privileged verifier (not built) is the only way to remove that limit. Hooks may be absent or bypassed; core code checks its own boundaries.

## Not built
Herdr and Project OS adapters, dashboard ledger view, MCP server, installer/uninstall changes, blocking pre-edit policy, state.json-as-projection (P1-08), run quarantine (P1-09), context index, hook multiplexer, plugin packaging.
