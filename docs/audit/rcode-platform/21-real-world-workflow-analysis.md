# 21 - Real-world workflow analysis (Scenarios A-G)

> Caveat: pre-diet tree (4.17.0+13); origin/main (v4.19.1, 53 commits ahead) not audited. Scenarios A-G are as defined by the owner's spec (verbatim excerpt in `_fragments/SPEC-RECUT.md`). "Supported" = backed by code or by a prompt the host LLM can follow; evidence IDs resolve in `evidence-index.md`; task IDs in doc 26. Legend: [P] prompt-only, [C] executable code, [X] external runtime (Claude Code, Herdr, git, MCP tools).

## Scenario A - Website Revamp

Next.js site needing architecture audit, design-system adoption, data-model changes, homepage redesign, comparison interface, SEO preservation, independent QA, security upgrade, production build.

**1. Current execution flow.** Human drives a chain of commands: `/rcode-map-codebase` or `rcode-scan` [P] -> `/rcode-new-project` / `/rcode-new-milestone` (roadmap with one phase per workstream) [P+C helpers] -> per phase `/rcode-discuss-phase`, `/rcode-ui-phase` (UI-SPEC), `/rcode-plan`, `/rcode-execute N` (LLM wave loop, executors commit through `rcode-tools commit`), `/rcode-verify-phase` (verifier + falsifier subagents), `/rcode-secure-phase`, `/rcode-browser-verify` (needs Chrome DevTools MCP) [P+X] (REPO-15, doc 03). Phases are sequenced by the roadmap; parallelism exists only inside a phase's waves (RAES-09).

**2. Actual supported capabilities.** Methodology per concern (architecture agent Waleed, UX/UI agents, SEO skills, security auditor/adversary agents, code review); phase/sprint state with ROADMAP reconciliation (REPO-10); commit hygiene in code (REPO-15); verifier with goal-backward and reachability checks (SEC-07); SEO skills are prose (doc 13 table); `plan check-wave-overlaps` for declared files (RAES-08).

**3. Missing capabilities.** Cross-phase dependency scheduling (e.g. data-model change must precede homepage redesign) beyond roadmap order; an executed production build, typecheck, e2e, a11y or visual regression gate (SEC-01, SEC-10: no axe/pa11y/playwright hits); SEO-preservation evidence (redirect map and ranking baseline are prose; no crawler/diff code); independent QA that is independent of model and context (verifier and falsifier are the same agent type and model, SEC-07); dependency/secret scanning as executed gates (doc 13); safe parallel phases (MEM-13).

**4. Manual intervention points.** Choosing which phases may run in parallel and creating worktrees; running the production build and browser tests by hand (or trusting the planner to have written them into `<verify>`, SEC-01); SEO baseline capture and redirect checking; merging parallel branches (MEM-14); deciding when QA is "independent"; push and deploy (guard blocks, `/rcode-ship` collides, SEC-23).

**5. Proposed future execution flow.** Same commands and methodology. The roadmap becomes a task graph with `depends_on` and `files_modified`; the scheduler admits ready tasks under `max_parallel`, serialising lockfile/schema/migration resources (MEM-17); each task claims a lease; configured gates (typecheck, unit, `next build`, Playwright e2e, SEO checks such as redirect-map status codes and sitemap diff, `npm audit`/secret scan) run as `gate run` with recorded exit codes and HEAD; QA verdict is a tool-recorded record from a verifier session different from the executor's (and optionally a different model tier); `phase complete` is granted only from evidence; ship needs a human approval file.

**6. Required architecture changes.** P0-01, P0-02, P0-04; P1-01, P1-03, P1-04, P1-05, P1-06; P2-01, P2-03, P2-05, P2-07; P3-02 (headless workers per task); P3-07 (spec `owns`/`never` to stop agents touching others' areas).

## Scenario B - Multi-Project Engineering Queue

Twenty projects with different tasks, dependencies, owners, priorities; some ready, some blocked, some need approval. Manage execution capacity without losing state?

**1. Current execution flow.** Not a supported flow. State is per project (`.rcode/state.json`, `.planning/`); the dashboard launcher is bound to a single `PROJECT_ROOT` and rejects a mismatched root (RAES-13); `workstreams` are branches of one repo's state, not repos; the only cross-project artifacts are `~/.rcode/decisions.jsonl` and `~/.rcode/orch-history.json` (keyed by `storyId` only, so two projects reusing `phase-3` collide, RAES-05). The owner today manages the queue outside rcode (Project OS work queue, herdr panes by hand, RAES-15).

**2. Actual supported capabilities.** Per-project state that survives process death as files (no loss across projects because nothing is shared); `rcode worktree` repair; Herdr skill guidance on wave size 3-5; per-project dependency order via `depends_on` in one project's plans.

**3. Missing capabilities.** Any cross-project queue, priority, owner or approval state; global capacity (no `max_parallel`, RAM or disk check, RAES-07, MEM-21; memory note: ~20 panes OOM on a 27 GB box); ready/blocked computation across projects; approval as a durable record (RAES-53); lost-update protection when many agents touch state (MEM-13); a way to see all 20 at once.

**4. Manual intervention points.** Everything: picking what to run next, launching panes, watching memory, recording approvals, noticing blocked projects.

**5. Proposed future execution flow.** Each project keeps its own ledger and scheduler. A per-user append-only queue index (`~/.rcode/queue.jsonl`) holds `{project, task, priority, owner, depends_on, state: ready|blocked|needs_approval|running}` and enforces a global `max_parallel` with free-RAM/disk admission. The Project OS work queue (`project_get_work_queue`, `task_next_and_start`) can feed the index through the optional tracker adapter; approvals are ledger events surfaced by the dashboard; adapters (local or Herdr) start workers; after any crash the per-project ledgers plus the index fold back to exact states.

**6. Required architecture changes.** P0-01; P1-01, P1-03, P1-04, P1-07; P3-04 (dashboard reads ledgers); P3-05 (Project OS adapter); P4-09 (queue index and global capacity). Core scheduler stays single-project; the index is the only cross-project piece.

## Scenario C - Interrupted Execution

Several agents are working when the orchestrator AND the machine unexpectedly terminate. What can be recovered, what is lost?

**1. Current execution flow.** Orchestrator = a parent LLM session with background `Task` subagents (or Herdr panes or dashboard PTYs); on machine death all processes end. A later `/rcode-resume-work` infers progress (RAES-04, MEM-26).

**2. Actual supported capabilities / what survives.**
- Recoverable: git commits already made, including on `worktree-agent-*` branches and their worktree directories (git objects are durable); `SUMMARY.md` files that were written; ROADMAP and phase artifacts; `state.json` as of the last completed rename (atomic, but no fsync, so a power loss can leave a stale or zero-length file, MEM-23); `.planning/MEMLOG.md` and `decisions.jsonl` appended lines; `HANDOFF.json` only if pause-work or a PreCompact hook happened to run (it does not on a crash, REPO-18); Herdr restores layout and cwd but not processes or conversations unless native resume applies (RT-11).
- Lost: which agent was working on which plan and with what attempt (no record anywhere; `agent-history.json` has no writer, RAES-04); the dead-agent detector is dead code (verified); uncommitted edits in worktrees (on disk but unattributed); `EXECUTION-LOG.md` entries the executor never wrote (prose-requested only); pending checkpoints/approvals (RAES-53); the orchestrator's context and wave plan; dashboard PTY sessions and in-memory history (RAES-03); hook breaker state.

**3. Missing capabilities.** Leases/heartbeats/attempts/idempotency keys (MEM-24); machine-readable in-flight state; partial-plan resume (RAES-56: a plan with 9/10 tasks done and no SUMMARY restarts, double-applying risk); orphan worktree/branch audit as code (MEM-20); crash-consistent state writes (MEM-23); recovery test coverage (none).

**4. Manual intervention points.** Reading `git log --all`, `git worktree list`, SPRINT-without-SUMMARY by hand or by a fresh LLM; deciding per plan whether to resume or restart; cleaning orphan branches; fixing a corrupt or stale `state.json` via `git checkout` (MEM-23).

**5. Proposed future execution flow.** Every claim, heartbeat, report and gate is an append-only ledger event; after reboot `rcode-tools run recover` folds the ledger and reports per task: lease expired, attempt number, base SHA, commits found on the recorded branch, uncommitted diff present; policy then retries (new attempt from the recorded base, skipping tasks whose commits exist), marks failed, or asks the human. State writes use fsync and a `.bak`. Herdr or local adapters re-attach where native resume exists; otherwise the task restarts from commits, never from terminal scrollback.

**6. Required architecture changes.** P0-01 (fsync, `.bak`, critical section); P0-03; P1-01, P1-02, P1-03 (recover), P1-06 (orphan audit and proof-of-merge); P3-02, P3-03 (`recoverSession`). Acceptance gate G4 (20/20 kill -9 trials).

## Scenario D - Independent Verification

An agent reports a feature complete but production build and browser tests fail. Does rcode detect this automatically?

**1. Current execution flow.** Executor self-check ticks boxes in SUMMARY.md; `run_verify_commands` runs only planner-declared `<verify>` commands; code review reads source; regression gate re-runs prior jest/vitest files; schema-drift is Prisma-only and non-blocking; verifier and falsifier read code with 10-second spot checks; then a grep over VERIFICATION.md and `phase complete` (doc 13 section 5; verified for `phase complete`).

**2. Actual supported capabilities.** Strong anti-self-certification design (SUMMARY is a claim; falsifier defaults to REFUTED); catches stubs, orphaned modules, dead wiring (SEC-07); `node --check` on changed JS/JSON at Stop (SEC-09).

**3. Missing capabilities.** **No, rcode does not detect this automatically** unless the planner happened to write a build or e2e command into some task `<verify>` or the UI smoke check hit the broken path (doc 13 s5; detection probability judged low, not measured). Missing: executed build/typecheck/e2e gates with captured exit codes (SEC-01), completion precondition in code (SEC-02), browser evidence artifacts (SEC-10), `verify artifacts/key-links` (SEC-04), non-jest regression runners (SEC-05).

**4. Manual intervention points.** A human runs the production build and browser tests, or notices at `human_needed`/UAT; a human edits the stamp to proceed (nothing stops an agent doing so either).

**5. Proposed future execution flow.** Gates configured per project type (`typecheck`, `unit`, `build`, `e2e`) run by `gate run` after each task/wave; each writes an evidence record (argv, exit code, HEAD, dirty flag, output hash, trace paths). The agent's "done" becomes a `task_reported` event; `task_verified` is granted only if every `required_for` gate has exit 0 at current clean HEAD, VERIFICATION passed, and a tool-recorded falsification from a different session exists. In this scenario `build` exits non-zero, so the grant is refused with a typed list of missing evidence, `phase complete` fails, and the dashboard shows `reported` not `done`. A mutation test keeps gates honest (P2-06).

**6. Required architecture changes.** P0-02 (interim guard), P0-10; P2-01, P2-02, P2-03, P2-04, P2-05, P2-06; P0-07 (dashboard `reported` vs `verified`). Acceptance gates G2, G9.

## Scenario E - SEO Research Workflow

Agents collect keyword data, inspect competitor sites, identify opportunities, validate sources, return a structured content plan. Supportable without CrewAI?

**1. Current execution flow.** Skills under `rcode/skills/seo/*` and the SEO growth/content orchestrator skills [P]; the host session calls whatever MCP tools exist (keyword, analytics, crawler tools are host-provided; prompts name them literally, RT-17); agents fan out via `Task`; the output is a Markdown plan. rcode ships no MCP config (RT-16); SEO external agents are "NOT bundled" (RT-21). The later SEO OS (4.18.0) exists only on main (unaudited).

**2. Actual supported capabilities.** Yes, without CrewAI, at the prompt level: personas/skills, host MCP tools, `Task` fan-out, file artifacts, memory bank for findings, `rcode-source-truth`/research skills (prose). CrewAI's Flows and guardrails are not required for orchestration shape (doc 20 s4).

**3. Missing capabilities.** Executable support for the parts that make research trustworthy: durable fan-out state (a dead agent's partial keyword pull is lost, MEM-24); a result schema for the content plan validated by code; source validation as evidence (fetched URL, status code, timestamp, content hash) rather than "agent says it checked"; paid-API cost confirmation and call budget (doc 14 s3; SEC-33 no ceilings); tool-role abstraction (`seo.keywords`) instead of literal `mcp__` names (RT-17); rate-limit handling that stops rather than rotating keys (RT-12).

**4. Manual intervention points.** Choosing and authorising paid tools; checking that cited competitor claims are real; re-running agents that died; deciding what is a sufficient content plan.

**5. Proposed future execution flow.** Tasks of `kind: research` in the ledger, each with a task envelope and a `result.json` carrying structured data plus `sources[]` (url, fetched_at, status, sha256). Validators run as gates: JSON-schema validation of the plan, source re-fetch with captured HTTP status, duplicate/contradiction checks. Integration descriptors map roles to host tools with `cost_confirm` and a call budget; quota/429 ends the task as `failed:rate_limited`. The final plan is a proposal needing human approval before downstream tasks consume it. All of it runs on the local adapter or Herdr; no new framework.

**6. Required architecture changes.** P1-01, P1-03, P1-07; P2-01 (validators reuse the gate runner); P3-01 (result contract); P3-09 (non-coding task kinds, validators, cost-confirm); P4-08 (integration descriptors). Optional: P4-01 MCP wrapper for other hosts.

## Scenario F - Automated Product Catalog Research

Agents discover AI tools, verify pricing, collect features, validate deals, propose structured data updates. Can rcode support this non-coding workflow through its existing architecture?

**1. Current execution flow.** Not designed for it. The nearest existing mechanisms are research skills, `rcode-domain-research`/`rcode-market-research`, subagents with WebFetch/WebSearch, and the file-handoff convention (CONTEXT/SUMMARY). State vocabulary and completion evidence are phase/sprint/commit-centric (`phases`, `sprints`, `executions[].commit_hash`, MEM-22).

**2. Actual supported capabilities.** Partially. The prompt layer is domain-agnostic: agents, workflows and skills can be authored for catalog research; file artifacts are inspectable and git-diffable (doc 20 C3); the memory bank can hold decisions; the verifier pattern (independent re-check) transfers conceptually.

**3. Missing capabilities.** A non-code notion of task and completion (state assumes commits and VERIFICATION.md); structured-data proposals as a first-class result (diff against the catalog file/DB, applied only after approval); executable verification for facts (re-fetch pricing page, record status/hash/price extracted, cross-source agreement); freshness/expiry for deals; scheduling/recurrence (rcode has no cron, RAES-63 out of scope); write isolation so agents cannot edit the catalog directly; budget for web calls.

**4. Manual intervention points.** Writing the workflows; verifying prices; accepting or rejecting proposed updates; running it again next week.

**5. Proposed future execution flow.** Yes through the same architecture once the ledger exists, with generic task kinds: `kind: catalog` tasks produce `result.json` with `proposed_changes[]` (entity, field, old, new, sources[]) and never write the catalog. Validators (schema check, source re-fetch with captured status and extracted value, two-source agreement threshold) run as gates; a task is `verified` only if validators pass; applying changes is a separate `approval_requested` -> `approval_granted` step performed by a tool that writes the catalog and commits. Recurrence stays outside rcode (host scheduler/cron invoking `rcode-tools run start`).

**6. Required architecture changes.** P1-01, P1-03, P1-07; P2-01; P3-01; P3-09 (task kinds and validators); P2-02 (agents cannot write the catalog or evidence paths); P4-08 (descriptors). Not required: new runtime, CrewAI.

## Scenario G - Security Incident

An agent discovers a compromised dependency or leaked secret. How is work stopped, evidence collected, affected tasks isolated, owner approval requested?

**1. Current execution flow.** No defined flow. Stopping = the human interrupts sessions or kills the dashboard PTY (`/api/stop` kills one session, RAES-02); `rcode-security-auditor`/`-adversary`/`rcode-dep-auditor` agents are LLM readers with Bash (SEC-28); `npm audit` is named in two Markdown files; no secret scanner appears anywhere (doc 13); the agent would report in chat and ask via `AskUserQuestion`.

**2. Actual supported capabilities.** Advisory: security phase review (`/rcode-secure-phase`), audit agents, bash-guard blocks some destructive git/rm commands (SEC-22), `rcode-tools commit` stages explicit files only (avoids `git add -A`), `.env` untouched by rcode. Memory/INDEX note "no secrets" (MEM-09). Nothing stops other running agents.

**3. Missing capabilities.** A global stop (freeze admission, cancel workers, revoke leases); durable incident record; evidence collection as tool output (scan command, exit code, affected files/packages, HEAD); isolation of affected tasks (no claim registry to find tasks touching the dependency or file); exfiltration guard (`cat ~/.ssh/id_rsa | curl` passes the guard, SEC-22); secret-in-memory protections (MEM-09); approval as a durable, attributable record (RAES-53); notification allowlist (SEC-29).

**4. Manual intervention points.** Noticing; killing panes and sessions; rotating the secret; deciding which branches/worktrees are tainted; deciding to resume; recording the incident; asking the owner.

**5. Proposed future execution flow.** Any agent, hook or gate can raise `run halt --reason`. Effects, all in code: the scheduler stops admitting; adapters `cancelTask` on every running worker (cancellation must reach the worker process); leases are revoked; tasks whose claimed files or declared dependencies intersect the incident are marked `blocked(needs_human)`; the security gate (secret scan, dependency audit) is recorded with exit code and evidence; an incident record links evidence paths; `approval_requested` goes to the owner (dashboard, optional Project OS `task_block`/`finding_create`) and resumption requires `approval_granted` by a human-created record. Tool outputs and memory pass through the secret scan before injection; evidence is unwritable by agents.

**6. Required architecture changes.** P0-04 (guard v2 incl. exfil patterns), P0-11 (secret scan on injected context); P1-01, P1-03, P1-04; **P1-09 (run halt / quarantine / incident record)**; **P2-07 (security scanners as gates)**; P2-02; P3-02 (cancel propagation); P3-05 (tracker mirror, optional).

## Cross-scenario pattern

All seven fail at the same three seams: (1) no recorded fact about in-flight work (ledger), (2) no executable completion/verification decision (gate + grant), (3) no admission control or global stop (scheduler, budgets, halt). A and D need gates, B and C need the ledger and queue, E and F need task kinds and validators, G needs halt plus scanners. P1 and P2 are those seams.

## Additional operating modes (kept from the first cut)

These extra modes, not in the owner's list, remain useful acceptance cases; each reuses the same changes.

| Mode | Current | Gap | Proposed | Tasks |
|---|---|---|---|---|
| H. Single-developer phase: plan, execute, verify, ship | works end to end in Claude Code; commit hygiene in code | no executed gates, `phase complete` unguarded, ship collides with guard (SEC-01/02/23) | ledger-recorded claims, gate evidence, completion grant, push approval file | P0-02, P0-04, P1-01..03, P2-01, P2-03 |
| I. Herdr multi-pane campaign ("orchestrate 8 agents") | prose runbook with keystrokes and `sleep 7` (RT-01, RT-04) | structured agent API unused, no capacity cap, no completion contract (RT-02, RAES-07, RT-03) | herdr adapter with `agent start`/`prompt --wait`, `result.json`, admission control | P1-04, P1-07, P3-01..03 |
| J. Project OS task-driven run | none (RT-13) | claim mapping, evidence upload, outbox | tracker adapter with idempotencyKey; `task_verify` human only | P3-05 |
| K. Audit-then-fix campaign (backlog drain) | hand-edited BACKLOG/STATE/SHARED (RAES-15) | typed queue, serialized resources, per-wave evidence | backlog shaped like `proposed-backlog.json`, gates before merge | P1-04, P1-06, P2-01, P2-03 |
| L. Long unattended `/rcode-autonomous` | no ceiling, no approvals record (SEC-33, RAES-53) | budgets, retry bounds, usage logger | ledger budgets, `max_attempts`, transcript-based usage | P1-01, P1-03, P1-07 |
| M. Cross-session continuity and non-Claude hosts | HANDOFF path mismatch, no trust fence, uneven IDE support (MEM-11, SEC-20, PROD-02) | working resume, fenced memory, honest tiers | one HANDOFF path, memory envelope, JSON envelope/MCP wrapper, support-tier table | P0-03, P0-11, P4-01, P4-03 |
