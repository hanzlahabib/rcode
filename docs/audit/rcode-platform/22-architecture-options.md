# 22 - Architecture options

> Caveat: pre-diet tree (4.17.0+13); origin/main v4.19.1 (53 commits ahead) not audited. Options and the 12 criteria are exactly as in the owner's spec (`_fragments/SPEC-RECUT.md`). Scores are engineering judgement grounded in cited findings, not measurements. Scale 1-5 where **5 is always the favourable end**: for Architectural complexity, Implementation effort, Cost and Dependency risks, 5 means low complexity/effort/cost/risk.

## Options

| Opt | Name (spec) | What it means for rcode |
|---|---|---|
| A | Improve Existing Prompt Framework | Keep everything as is; fix defects with better prompts, more workflow text and grep-the-markdown tests (the pattern of `c017a1f7`, SEC-03). |
| B | Local Execution Orchestrator | Keep the file framework; P0 fixes plus a lightweight executable layer on `rcode-tools`: JSONL ledger, leases, ready-queue scheduler, budgets, gate runner, completion grant. No daemon. Runtime adapters optional. |
| C | Herdr-Powered Orchestrator | Herdr is the execution adapter; rcode does planning, task state, workflows and verification. (State, scheduling and verification still need rcode code, so C without B's layer reduces to prose plus panes.) |
| D | Independent Runtime Platform | rcode builds its own process/agent runtime (supervisor daemon, task graph, own supervision), with optional third-party adapters. |
| E | Hybrid Agent Platform | Multiple runtime adapters, durable workflow execution, optional Project OS, extensible plugins. |

## Scores (12 criteria)

| # | Criterion | A | B | C | D | E | Main evidence |
|---|---|---|---|---|---|---|---|
| 1 | Architectural complexity (5 = low) | 5 | 4 | 3 | 1 | 1 | B adds ~7 small stdlib modules (doc 23); C adds an external binary and an API contract; D/E add a daemon, adapters, plugins |
| 2 | Implementation effort (5 = low) | 5 | 4 | 3 | 1 | 1 | P0 is days, M1 is 9 tasks (doc 26); C needs the same ledger/gates anyway; D/E are months |
| 3 | Reliability | 1 | 4 | 3 | 4 | 5 | MEM-13 (measured 2-4/12), MEM-24, RAES-04; Herdr restores layout not intent (RT-11) and its state is screen-derived; D/E reach most with durable execution if built correctly |
| 4 | Maintainability | 3 | 4 | 3 | 1 | 2 | bus factor 1 (REPO-04); D owns a whole runtime; E's plugin surface multiplies contracts |
| 5 | Backward compatibility | 5 | 4 | 3 | 2 | 3 | RAES-63 shadow-mode migration keeps workflows working; D replaces the lifecycle |
| 6 | Cost (5 = low) | 5 | 4 | 3 | 1 | 2 | engineering + token cost of benchmarks (doc 27); C adds licence/legal cost (R3); D/E large |
| 7 | Security | 2 | 3 | 2 | 3 | 4 | SEC-22/24; C inherits skip-permissions panes (RT-04); D/E can own a permission broker but widen attack surface; B adds approval files, deny-set hooks, no-new-listener |
| 8 | Portability | 2 | 4 | 2 | 4 | 5 | RT-06 (Claude-only Task); C is tied to Herdr's platform/kinds (Linux/macOS per doc 20); B's local adapter is headless on any host CLI; E has multiple adapters |
| 9 | Dependency risks (5 = low) | 5 | 5 | 2 | 3 | 3 | PROD-05 (1 runtime dep); Herdr API drift, integration outdated, licence unverified (RT-08, R3); D's optional adapters; E's plugins |
| 10 | Open-source adoption | 4 | 5 | 2 | 2 | 3 | npx install, zero infra (REPO-03); Herdr is a prerequisite binary; D/E raise the bar to adopt |
| 11 | Product differentiation | 1 | 4 | 2 | 3 | 5 | Claude Code now ships skills/subagents/hooks/plugins/teams (doc 20 s5); evidence-gated completion plus ledger is not a documented built-in; Herdr already differentiates itself |
| 12 | Long-term extensibility | 2 | 4 | 3 | 4 | 5 | adapters/trackers behind interfaces (docs 09, 10, 18); B's layer is the first slice of E |
| | **Total (unweighted, max 60)** | **40** | **49** | **31** | **29** | **39** | |

Sensitivity (recomputed from the table): doubling Reliability, Security and Long-term extensibility gives B 60, E 53, A 45, D 40, C 39. Doubling Complexity, Effort, Maintainability and Cost gives B 65, A 58, E 45, C 43, D 33. B leads under both (A is the runner-up when cost/effort dominate, which is why it is the right first week but not a direction); E closes the gap only when reliability and extensibility dominate.

## Recommendation: ONE primary direction, Option B (Local Execution Orchestrator), evolving toward E

Primary direction is **B**: it is the only option that fixes the measured defects (state loss, ungated completion, unrecoverable parent death, doc 21 scenarios C and D) without taking on infrastructure the distribution model cannot carry (npx installer, loopback-only, single maintainer). Its parts (ledger, leases, scheduler, gate runner, adapter interface, tracker interface) are literally the first slice of E, so nothing is thrown away. Herdr (C's idea) and Project OS (E's idea) arrive as optional adapters on B.

### Why the others should not be the immediate goal

- **A**: lost updates, bypassable guards and an unrecoverable parent are code problems; each recent prose fix (`#1021`, `#1090`, `#1097`) shows the same defect class returning (RAES-60). Cheap and right for the first week, insufficient as a direction.
- **C**: Herdr gives panes, status detection and layout persistence, not task intent, leases, completion evidence or capacity policy (RT-11); its state detection reads screens (unknown prompts look idle); the licence of the canonical repo is unresolved (R3, AGPL claim); makes a prerequisite of an external binary that Windows and many users lack. Right role: optional adapter (P3-03), where it adds observability and a readiness handshake.
- **D**: a daemon rewrite while `state.json` still loses writes and completion is unguarded; the highest maintenance burden for a single maintainer; no evidence yet that single-process library scheduling is insufficient; would also compete with Herdr and the host's own agent loop, which the project must never rebuild.
- **E as the immediate goal**: it is the right destination but it needs B's ledger, gates and adapter contracts first; building the plugin and multi-adapter surface before the contracts are stable freezes accidental shapes (RT-19).

### Escalation triggers B -> E (any two, measured via doc 27)

1. Unattended runs that must outlive the invoking terminal for hours with more than ~8 concurrent workers.
2. Cross-project or cross-repo scheduling needing one authoritative scheduler beyond the queue index (scenario B, RAES-13).
3. Ledger fold latency over target (10k events > 100 ms) or multi-writer contention O_APPEND cannot serve (NFS/SMB users).
4. Demand for push-based live control from the dashboard that the file ledger cannot meet.
5. Third parties asking to ship adapters/plugins (then publish the plugin manifest, doc 18).
6. A second maintainer able to operate a service.

Until then the supervisor substrate stays `server/orchestrator.js` (PTY) plus adapters, reading and writing the ledger.
