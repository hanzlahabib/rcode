# 23 - Recommended target architecture (Option B, evolving toward E)

> Caveat: designed against the pre-diet tree (4.17.0+13). Module names are proposals; every module wraps or extends something that exists today (cited). Nothing here has been built or benchmarked.

## 1. Principles

1. **Prompts for cognition, code for facts.** Methodology, personas, planning prose, review judgement stay Markdown. State transitions, scheduling, ownership claims, gates, budgets and policy checks are code with exit codes and tests (RAES-50, RAES-63).
2. **Single writer or append-only.** No read-modify-write of shared files outside one critical section; run state is an append-only JSONL ledger (MEM-13, docs/12).
3. **Agents request, code grants.** An agent may report completion; only `rcode-tools` grants it, from evidence code produced (SEC-02, doc 13 section 6).
4. **Adapters at the edges.** Runtime (local/Herdr/inline), tracker (Project OS/GitHub), tools (MCP roles) are interfaces with a contract suite; core never names a vendor.
5. **Degrade honestly.** Missing gate config, missing Herdr, unreachable tracker: continue locally and mark `unverified`/`queued`, never silently succeed.
6. **Never rebuild** Herdr's session manager, the host's agent loop, or a vector DB.

## 2. Layers

```mermaid
flowchart TB
  subgraph HOST["Host runtimes (external)"]
    CC["Claude Code (Task, hooks)"]
    OTH["Codex / Cursor / Gemini (files + JSON CLI)"]
    HD["Herdr 0.9.x (optional)"]
  end
  subgraph PROMPT["L1 Prompts (Markdown, unchanged home: rcode/)"]
    WF["workflows, commands, agents, skills, references"]
  end
  subgraph CORE["L2 Local execution layer (new, Node, stdlib-only, no daemon)"]
    LED["run-ledger.cjs  append-only JSONL + fold"]
    LSE["lease.cjs  claims, heartbeat, attempts, idempotency"]
    SCH["scheduler.cjs  one wave algorithm, ready-queue, admission control"]
    GAT["gate.cjs  execFile gates, evidence records"]
    GRA["grant: phase/task complete from evidence"]
    BUD["budget.cjs  phases, spawns, wall-clock, bytes"]
    POL["policy: bash-guard v2, approval files, path deny set"]
    WMG["wave-merge.cjs, git preflight"]
  end
  subgraph STATE["L3 Durable files (survive process death)"]
    RUNS[".rcode/runs/RUN/events.jsonl"]
    EVD[".rcode/evidence/RUN/*.json (agent-unwritable)"]
    ST[".rcode/state.json  (projection)"]
    PL[".planning/**  PLAN SPRINT SUMMARY VERIFICATION"]
    MEMB[".rcode/memory/**  (written via tool)"]
  end
  subgraph ADP["L4 Adapters (interfaces + contract suite)"]
    RA["RuntimeAdapter: inline | local-process (default) | herdr"]
    TA["TrackerAdapter: none | github | project-os (outbox)"]
    TR["Tool roles -> MCP/CLI mapping"]
  end
  subgraph OBS["L5 Views"]
    DASH["dashboard.js (GET only) reads ledger"]
    MCP["optional stdio MCP wrapper (read-mostly)"]
    CLI["rcode-tools JSON envelope"]
  end
  WF -- "calls rcode-tools" --> CLI
  CLI --> LED & GAT & SCH & BUD & GRA
  SCH --> LSE --> LED
  GAT --> EVD
  GRA -- "requires" --> EVD
  LED --> RUNS
  GRA --> ST
  RA -- "spawn/observe" --> HOST
  RA -- "events" --> LED
  TA -- "claim / evidence / finish" --> LED
  DASH --> RUNS & PL
  MCP --> CLI
  POL -. "hooks" .- CC
```

## 3. What is prompt, what is code (decision table)

| Concern | Today | Target | Finding |
|---|---|---|---|
| Phase/plan decomposition, personas, review judgement | prompt | prompt | RAES-50 |
| Wave computation | two divergent algorithms, one LLM-run loop | one function, cycle = error; scheduler runs it | RAES-09 |
| Who runs what now (ready queue) | LLM wave loop | scheduler admits; LLM executes the work content | RAES-63 |
| Ownership of files | declared at plan time, exact-match | claim registry + glob containment + merge-time diff check | MEM-15 |
| In-flight work | host Task state only | ledger: claim, heartbeat, report, attempt | MEM-24, RAES-04 |
| Completion | grep in prose, `phase complete` unguarded | grant from evidence at clean HEAD | SEC-02 |
| Quality gates | LLM-run, no record | `gate run` with exit code, HEAD, tail hash | SEC-01 |
| Approvals | chat prompts | ledger events (`approval_requested/granted`); push = approval file | RAES-53, SEC-23 |
| Budgets | prose | code, persisted | SEC-33 |
| Memory writes | LLM edits files | tool applies deltas, secret scan, serial | MEM-01, MEM-08 |
| Merge of worker branches | 100 lines of prose bash | `wave merge` + proof-of-merge before delete | MEM-14 |
| Model choice | two resolvers, one dead branch | one resolver from AgentSpec tier + config policy | RAES-24 |

## 4. Run lifecycle (target)

```mermaid
sequenceDiagram
  autonumber
  participant L as LLM orchestrator (workflow prose)
  participant T as rcode-tools
  participant S as scheduler
  participant A as RuntimeAdapter
  participant W as Worker (agent)
  participant G as gate runner
  participant LG as ledger
  L->>T: run start --phase 3
  T->>LG: run_started (workflow_version, base_sha, budget)
  loop until ready-queue empty or budget hit
    L->>T: run next
    T->>S: admit? (deps verified, max_parallel, claims, resources, disk)
    S-->>L: task_ready(plan A) or wait
    L->>A: startTask(envelope, permission profile, model id)
    A->>LG: task_claimed (lease, attempt, idempotency key)
    A->>W: spawn / prompt
    W-->>LG: heartbeat (hook or adapter)
    W-->>A: result.json + commits
    A->>LG: task_reported
    L->>T: gate run unit,build
    T->>G: execFile, timeout, cap
    G->>LG: gate_recorded (exit, head, dirty, hash)
  end
  L->>T: phase complete 3
  T->>LG: fold; require evidence exit 0 at HEAD, VERIFICATION passed, falsification record
  alt grant
    T-->>L: ok, status complete (ledger event task_verified)
  else refuse
    T-->>L: typed error with missing evidence list
  end
```

Recovery: `run recover` folds the ledger, lists expired leases, finds branch commits per attempt, and emits a plan (retry task / mark failed / ask human). Idempotency key = `plan_id + base_sha`; a task whose commits already exist on the recorded branch is skipped.

## 5. Component details

- **Ledger** (`rcode/bin/lib/run-ledger.cjs`): one JSON object per line, under 4 KB, single `appendFileSync` with O_APPEND; reader skips a torn last line; `schema_version` per event. Pattern already proven in `memlog.cjs:69-72` and `state-io.cjs:294-298` (MEM-10, docs/12). Per-worktree ledgers merge by concatenation (no conflicts). Untracked by default (`.rcode/runs/` in the managed ignore block).
- **Leases** (`lease.cjs`): O_EXCL claim file + event; TTL with heartbeat; liveness by PID only on same host, otherwise by TTL.
- **Scheduler** (`scheduler.cjs`): reads existing SPRINT frontmatter (`depends_on`, `wave`, `files_modified`, `owner`, `autonomous`, `sequential`) plus new optional `max_attempts`, `deadline`, `verify`. Admission: deps `verified` (configurable `reported`), `max_parallel` (config default 4, wave-design.md), free-disk/RAM soft cap, claim overlap (glob/dir containment), `serialized_resources`. Shadow mode first (P1-05).
- **Gate runner** (`gate.cjs`): gates from `.rcode/config.yaml`; `execFile` argv (no shell); records evidence JSON; agents cannot write `.rcode/evidence/` or `.rcode/runs/` (pre-edit deny set).
- **Grant**: `phase complete`/`task complete` refuse unless every `required_for` gate has `exit_code==0` at current HEAD with clean tree, VERIFICATION.md `status: passed`, a tool-recorded falsification with a different session id, and no unresolved `human_needed` without a human `accept` record. No gate config: allowed with `unverified:true` banner.
- **Policy** (`bash-guard v2`): tokenize argv, resolve git global options, deny set (push, force, `branch -D`, `worktree remove --force`, `gh pr merge`, `npm publish`, deploy verbs), push requires a human-created approval file bound to branch+SHA also checked by a git pre-push hook. Still labelled defence-in-depth; host permission modes remain the real boundary (SEC-22).
- **RuntimeAdapter** (docs/09 section 3): `inline` (today's Task path, default until proven), `local-process` (headless `claude -p --output-format stream-json`, explicit argv, explicit model id, permission profile), `herdr` (`agent start/prompt --wait/wait`, `pane report-agent` from a Stop hook, `events.subscribe`; capability probe via `herdr status` and `api schema`; Herdr state is a liveness hint, completion comes from `result.json`). Quota/429 maps to `failed:rate_limited`; no provider/account failover.
- **TrackerAdapter**: GitHub-sync pattern; Project OS via host MCP tools with outbox (ADR 7). Default `none`.
- **Dashboard**: `dashboard.js` stays GET-only and gains `/api/runs` from the ledger; `orchestrator.js` stays a PTY launcher whose sessions register as runs; both get Host/Origin hardening (P0-07).

## 6. Directory and file layout (additions only)

```
.rcode/runs/<run_id>/events.jsonl        ledger (untracked)
.rcode/runs/<run_id>/leases/<task>.claim O_EXCL claim files
.rcode/evidence/<run_id>/<ts>-<gate>.json  tool-written only
.rcode/outbox.jsonl                       tracker events awaiting delivery
.rcode/approvals/<branch>-<sha>.json      human-created push approvals
.rcode/config.yaml                        + gates:, runtime:, tracker:, budgets:, protected_branches:
rcode/bin/lib/{run-ledger,lease,scheduler,gate,budget,wave-merge,contracts}.cjs
rcode/bin/lib/runtime/{adapter,inline,local,herdr}.cjs
rcode/bin/lib/tracker/{adapter,projectos}.cjs
```

`state.json` remains for humans/dashboard as a projection (P1-08); `.planning/**` remains the human-readable artifact store and the verifier's input.

## 7. Invariants (testable)

I1 events are append-only and fold deterministically. I2 at most one live lease per task. I3 no `complete` without evidence at HEAD. I4 agents cannot write evidence/ledger/approval paths. I5 no dispatch beyond budget. I6 no push without an approval bound to branch+SHA. I7 adapter never infers success from terminal text. I8 tracker outage never blocks local work. I9 no secrets stored by rcode (credentials owned by the MCP host).

## 8. Explicit non-goals

No SQLite/Redis, no resident daemon (until escalation triggers, doc 22), no Python/CrewAI, no own agent loop, no own sandbox (delegate to host/devcontainer), no agent-to-agent message bus, no hosted brain server before the local layer, no SDK package or marketplace now (docs 18, 20).
