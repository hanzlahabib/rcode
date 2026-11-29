# 25 - Architecture decision records

> Caveat: decisions are made against the pre-diet tree (4.17.0+13); main (v4.19.1) not audited. All ADRs are **Proposed** pending owner approval (docs/adr/0003 is the only existing draft ADR; these use a separate numbering "AUD-n" to avoid collision). Task IDs refer to doc 26. Status vocabulary: Proposed / Accepted / Superseded.

## AUD-1 Runtime abstraction

| Field | Content |
|---|---|
| Context | Workers are LLM CLI sessions whose lifecycle rcode does not control; Task() is Claude-only (RT-06); only `server/orchestrator.js` spawns processes (RAES-02). |
| Problem | No boundary between task envelope (rcode) and worker lifecycle (host/Herdr/process); Herdr probe is `command -v herdr` (RT-09); model selection is Claude-tier centric (RT-05). |
| Current | `inline` Task() by prompt; Herdr by keystrokes; PTY launcher in the dashboard; no `RuntimeAdapter` in code (RT-07). |
| Options | (1) keep per-skill choreography; (2) one adapter interface with `inline`, `local-process`, `herdr`; (3) make Herdr the abstraction; (4) adopt Claude Agent SDK/other framework as the abstraction. |
| Decision | **(2).** Interface per doc 24 B5; `inline` stays default until `local-process` passes the contract suite; Herdr is one optional adapter; completion is read from `result.json`, never from terminal text; quota/429 maps to `failed:rate_limited` with no provider/account failover. |
| Pros | Provider-neutral; testable with a scripted fake worker; headless gives exit code + JSON (RT-10). |
| Cons | New code launches processes (largest new risk surface); two worker modes (headless vs interactive pane) to maintain. |
| Security | Explicit argv and model id; permission profiles `read-only`/`workspace-write`/`bypass-isolated` (last only in a disposable worktree); env allowlist; no skip-permissions by default. |
| Migration | Shadow-mode ledger first (P1-05); adapter introduced behind `runtime.adapter` (default `inline`); skill reduced to policy. |
| Reversibility | High: config flag; inline path untouched. |
| Validation | Adapter contract suite on every adapter; kill -9 + recover; G4/G5. Tasks P3-01, P3-02. |

## AUD-2 Durable state and run ledger

| Field | Content |
|---|---|
| Context | `state.json` is one mutable blob with a lossy lock (MEM-13 measured 2-4/12), no task entity, no in-flight record (MEM-22, MEM-24). |
| Problem | Crash/parallelism cannot be reasoned about; rerun edits fields nothing reads (RAES-57). |
| Current | atomic rename without fsync; read-modify-write outside the lock; recovery by artifact archaeology (RAES-04). |
| Options | (1) fix `writeState` only; (2) append-only JSONL ledger + derived snapshot; (3) SQLite; (4) external workflow DB. |
| Decision | **(1) immediately (P0-01) and (2) as the run record (P1-01..03).** `state.json` becomes a projection (P1-08). Not SQLite: `node:sqlite` absent/experimental on `engines >=18`, native modules risk the npx installer, event volume is hundreds per run (docs/12 option 3). |
| Pros | One correct concurrent pattern already in repo (memlog, decisions.jsonl); deterministic replay; torn last line is the worst case; merges by concatenation. |
| Cons | Not safe on NFS/SMB; Windows `O_APPEND` semantics differ; events must stay under ~4 KB; fold cost grows with run length. |
| Security | Ledger and evidence paths denied to agents (P2-02); events carry no secrets; untracked by default. |
| Migration | Additive; ledger absent = legacy mode; `schema_version` per event. |
| Reversibility | High until `state.json` projection ships (P1-08); then needs the fold. |
| Validation | G1, G4, G5; fuzzed truncation test; 10 concurrent appenders. Escalation to SQLite/daemon: doc 22 triggers. |

## AUD-3 Workflow engine

| Field | Content |
|---|---|
| Context | 131 workflows are LLM-interpreted prompts, not state machines (RAES-50); the helper layer is real (RAES-51); recent fixes keep moving logic from prose to code (#1021, #1090, #1097). |
| Problem | No step cursor, retry, timeout, cancel, approval record or resume (RAES-53, RAES-55, RAES-56). |
| Current | Sequencing, wave loop, gates, merge are prose; two wave algorithms (RAES-09). |
| Options | (1) none; (2) adapter to Temporal/LangGraph/Argo; (3) CrewAI Flows; (4) small own engine = ledger + scheduler + gate runner, workflows remain the work content. |
| Decision | **(4)**, scope-capped: ready-queue over existing SPRINT frontmatter, admission control, leases, gate runner, grant; no general DAG authoring, no distributed workers, no cron (RAES-63). External platforms rejected: operational dependency larger than the problem and rcode still needs its own gate/evidence semantics (doc 20 s4). Borrow ideas only: task-level checkpoints, guardrail-with-retry, event schema. |
| Pros | Fixes the recurring "gate variable never set" class by moving the decision into code; testable; no new infrastructure. |
| Cons | Writing a scheduler is real work; LLM remains in the loop for work, so end-to-end reliability stays probabilistic. |
| Security | Scheduler enforces budgets and claim overlap; refuses dispatch beyond ceilings. |
| Migration | Shadow mode (P1-05) -> active for `execute` only -> other workflows later. Fix RAES-54/57/60/22 first. |
| Reversibility | High: workflows keep working if scheduler off. |
| Validation | wave golden fixtures; divergence report from shadow phases; G4/G5. Tasks P1-04, P1-05. |

## AUD-4 Herdr

| Field | Content |
|---|---|
| Context | Herdr 0.9.5 (protocol 22) is installed; it exposes `agent start/prompt --wait/wait/explain`, hook-reported state, `events.subscribe` (RT-02, help-verified). The rcode skill keystroke-injects and screen-scrapes (RT-01); `herdr api schema` and `agent` verbs not executed against live agents. |
| Problem | Fragile launch (`sleep 7`, alias `cld`, `send-text`), heuristic completion, no capability/version probe, integration outdated here (RT-04, RT-08, RT-09). Licence of the canonical repo unverified (R3). |
| Current | Prose runbook; durable campaign state in hand-edited Markdown. |
| Options | (1) status quo; (2) optional adapter using the structured API; (3) Herdr as orchestrator; (4) build own multiplexer. |
| Decision | **(2).** `runtime.adapter: herdr` uses `agent start --kind`, `agent prompt --wait --timeout`, `pane report-agent` from a Stop hook, `events.subscribe`; capability probe via `herdr status` + `api schema`; Herdr state is a liveness hint, completion = `result.json` + commits; external process only, nothing vendored; local adapter when Herdr is absent or old. Never rebuild its session manager. |
| Pros | Human-observable panes, session persistence, readiness handshake, bracketed paste. |
| Cons | Extra moving part; docs-reported event semantics (no replay, `events_lost`); state detection screen-derived (unknown prompts read as idle); AGPL risk unresolved; Gemini/Cline "less tested". |
| Security | Workers still run with whatever permission profile the adapter passes; panes do not contain network or home writes; no key rotation, ever. |
| Migration | Skill keeps legacy verbs as documented fallback for older Herdr. |
| Reversibility | Total: config. |
| Validation | Contract suite against a stub agent on 0.9.5; unavailable-Herdr degradation test. Owner verifies licence first. Task P3-03. |

## AUD-5 Project OS

| Field | Content |
|---|---|
| Context | No integration exists (RT-13). Tool schemas read in this synthesis for 5 tools: `idempotencyKey` on writes, `task_next_and_start` claims, `task_finish` takes evidence + follow-ups, `task_add_verification_evidence` moves verification to PENDING, `task_verify` is a separate manager call, `changes_since` cursor. Server text: `APPROVAL_REQUIRED` = saved as an owner proposal, do not retry. |
| Problem | Second external status plane (RT-15); OSS users have no Project OS. |
| Current | GitHub sync CLI is the only tracker (ADR 0001 pattern). |
| Options | (1) none; (2) hard-wire MCP calls into workflows; (3) optional TrackerAdapter via host MCP tools with an outbox; (4) webhook/REST service. |
| Decision | **(3).** Default `tracker: none`; claim -> phase with `external_ref`; push notes and verification evidence at checkpoints; `task_finish` only after rcode gates are green; **`task_verify` is never called by rcode** (human/manager); `APPROVAL_REQUIRED` -> park and report, never retry; idempotencyKey = hash(task_id, phase, step, content digest); unreachable -> `.rcode/outbox.jsonl`, never block local work; rcode stores no credentials (host owns MCP auth). rcode authoritative for engineering status, Project OS for business status, no two-way edits of one field. |
| Pros | Idempotent replay; clear ownership; no new service. |
| Cons | Depends on host exposing MCP tools; tool names are host-specific (RT-17), so detection by prefix; remaining ~30 tools unverified. |
| Security | Least privilege: only claim/note/evidence/finish; no verify, no delete; per-send human approval for any outbound-message tools. |
| Migration | Adapter package/overlay under `.rcode/custom` or optional module; no Project OS names in core workflows. |
| Reversibility | Total: `tracker: none`. |
| Validation | Adapter contract suite with fake MCP responses; outbox replay idempotency test. Task P3-05. |

## AUD-6 Memory

| Field | Content |
|---|---|
| Context | Memory Bank is git-tracked Markdown; code only reads/scores; every write is an LLM workflow (MEM-01); selector heuristic is good but head-truncates and injects stale distillates (MEM-04, MEM-05); no secret scan, no trust fence (MEM-09, SEC-20). |
| Problem | Integrity and injection risk; parallel agents cannot write memory (MEM-08); four overlapping decision stores (MEM-10). |
| Current | `.rcode/memory/**`, `.rcode/context/**` (second "memory bank"), memlog, `state.decisions[]`, `~/.rcode/decisions.jsonl`. |
| Options | (1) keep as is; (2) vector DB; (3) keep Markdown, add executable guardrails and a tool write path. |
| Decision | **(3).** Fence + provenance envelope and secret scan before injection (P0-11); tool-applied deltas, serial single writer, section-level chunking, one staleness threshold (P4-06). Never a vector DB (differentiator is auditable git memory; doc 20 C8). |
| Pros | Cheap, deterministic, auditable; keeps git diffs. |
| Cons | Retrieval stays heuristic (no BM25/embeddings); agents must return deltas rather than edit. |
| Security | Memory is a trust boundary; injected text is data, not instructions; secrets blocked on write. |
| Migration | Files unchanged in format. |
| Reversibility | High. |
| Validation | secret fixture never injected; stale distillate replaced by sources; parallel delta test. Tasks P0-11, P4-06. |

## AUD-7 Agent definitions

| Field | Content |
|---|---|
| Context | Frontmatter is only name/description/tools/color; four roster sources; two id mismatches; a dead quality-model branch; five dual-mode personas; no agent can spawn (RAES-21, 22, 24, 26, 27, 29). |
| Problem | Contracts and permissions are prose; routing tables are duplicated by hand; read-only roles still carry Bash. |
| Current | `team.yaml` joined to files by lenient parity tests. |
| Options | (1) leave; (2) nested YAML in frontmatter; (3) sidecar spec in `team.yaml`, flat scalars only in frontmatter; (4) TOML/other format. |
| Decision | **(3).** `AgentSpec` (doc 24 B6) in `team.yaml`; strict schema + parity test; generate AGENT_IDS, VALID_OWNERS, classify-plan tables; one resolver (`model_tier`); canonical id == file stem == name == team id == profile key; Raees keeps no Task tool unless a decision is made to let it spawn (then add it explicitly and enforce via spec). |
| Pros | One edit point per agent; checkable overlaps (`owns`/`never`); permissions enforceable by hook. |
| Cons | Migration of 46 entries; nested structure breaks the regex readers unless updated together. |
| Security | `permissions` enforced by hook (P3-08); read-only reviewers lose Bash where possible. |
| Migration | Validate-only first; generate nothing at install initially. |
| Reversibility | High. |
| Validation | strict parity; resolver table test (46 x 4); G8. Tasks P0-09, P3-06, P3-07, P3-08. |

## AUD-8 Tool security and policy

| Field | Content |
|---|---|
| Context | bash-guard is the only blocking hook and "NOT a security boundary" (SEC-22); push approval is a self-typable token; `/rcode-ship` pushes unprompted (SEC-23); dashboard launches skip-permissions agents with no Host check (SEC-24); hooks execute repo-local code (SEC-21); one shell sink (SEC-25); untrusted memory injected (SEC-20). |
| Problem | Safety claims rest on regex and prose; maintainer's repo policy ships to every consumer by default (REPO-12). |
| Current | Regex deny list, fail-open hooks with a circuit breaker (excluded for guard). |
| Options | (1) accept best-effort; (2) tokenizer + approval files + deny-set hooks + host permission modes; (3) full sandbox/broker; (4) MCP tool gateway that actually denies. |
| Decision | **(2) now, label as defence-in-depth; delegate real isolation to the host (permission modes, devcontainer).** Tokenizer-based deny set; push = human-created approval file bound to branch+SHA, checked by hook and git pre-push; deny set for Edit/Write (`.git/`, `.claude/settings*.json`, `.env*`, evidence, ledger); dashboard Host/Origin hardening and view-only default ON; agents launched with configurable permission mode (default acceptEdits); webhook host allowlist. (3) rejected for now (own sandbox is out of scope); (4) revisit with the MCP wrapper. |
| Pros | Closes measured bypasses; removes self-approval; small code. |
| Cons | Still a denylist; fail-closed on guard crash may block legitimate work; behaviour change for consumers. |
| Security | This ADR is the security policy; policy table per operation class in doc 15 section 3. |
| Migration | Legacy token accepted with warning for one release; config flag to restore. |
| Reversibility | Medium (defaults change). |
| Validation | G3, G7; corpus tests; Host/Origin fixtures. Tasks P0-04, P0-07, P0-08, P2-02, P3-08. |

## AUD-9 Quality verification

| Field | Content |
|---|---|
| Context | Strong prompt design (independent verifier, falsifier) but no executed gate, no exit-code evidence, `phase complete` ungated, verify artifacts/key-links not implemented (SEC-01, 02, 04, 07). |
| Problem | "Agent says done, production build and browser tests fail" is likely undetected (doc 13 s5). |
| Current | grep over an LLM-written file. |
| Options | (1) more prompts; (2) gates run by code with evidence records and a completion grant; (3) rely on CI only. |
| Decision | **(2).** Agents *request*, code *grants*: `gate run` writes evidence (argv, exit, signal, HEAD, dirty, tail hash); grant requires exit 0 at clean current HEAD, VERIFICATION passed, tool-recorded falsification by a different session, no open `human_needed` without a human `accept` record; no gate config -> allowed but `unverified:true` and visible. Interim guard at P0-02. LLM verification stays for wiring/intent/UX. |
| Pros | Removes sycophancy/regression from the completion path; reusable CI pattern (SEC-11); evidence for Project OS. |
| Cons | Runs project commands (time, flakiness); a session id is not proof of independence; config surface. |
| Security | `execFile` no shell, timeouts, output cap; evidence unwritable by agents; commands come from repo config so they inherit repo-trust (document it). |
| Migration | Phase-level first, task-level later; unverified degrade keeps old projects working. |
| Reversibility | Medium (semantics change), flag `workflow.completion_guard`. |
| Validation | G2, G9; mutation fixtures; behavioural temp-repo tests. Tasks P0-02, P2-01..P2-06. |

## AUD-10 Open-source core boundary

| Field | Content |
|---|---|
| Context | MIT, single maintainer, npx install, 1 runtime dep (ws) + optional node-pty (PROD-05); Gemini advertised but not installed (RAES-36); tracked mirror drift (REPO-02); owner-specific content in shared files (herdr skill `sm-worktrees`, RT-04); ATTRIBUTION not shipped (PROD-09). |
| Problem | Where OSS core ends and owner-specific/optional integrations begin; what is a supported contract. |
| Current | No SDK, no plugin manifest; de facto contracts are rcode-tools JSON, file formats, frontmatter, hook entrypoints (RT-25). |
| Options | (1) everything in core; (2) core + optional modules/adapters via descriptors; (3) full plugin SDK/marketplace; (4) split into several packages. |
| Decision | **(2).** **Core** = state/ledger/scheduler/gates/policy, rcode-tools JSON envelope, agents/workflows/skills, installer, dashboard (GET), local adapter. **Optional** (module/overlay, default off, no vendor names in core workflows) = Herdr adapter, Project OS/GitHub trackers, SEO suite, MCP wrapper, integration descriptors (Ahrefs/SerpUp etc.). **Stable contracts** (documented, versioned): envelope, task/result, ledger events, AgentSpec, hook ABI, provider descriptor. **Not now**: published SDK/types package, marketplace, runtime code-loading plugins. Support-tier table replaces the IDE list; ship ATTRIBUTION/NOTICE with upstream MIT texts after owner/legal review; license of integrated external tools (Herdr) stays external-process-only. |
| Pros | Keeps the zero-infra promise; clear support promises; supply-chain surface unchanged. |
| Cons | Third-party extension stays limited to descriptors/overlays; module search path work needed (P4-08). |
| Security | Plugins (later) declare permissions, no auto-exec on install, live under a protected dir; npm publish via CI with provenance (SEC-27). |
| Migration | README/package metadata regenerated from facts; Gemini removed or implemented. |
| Reversibility | High. |
| Validation | install-matrix, release dry-run with provenance, support-tier table parity test. Tasks P4-03, P4-04, P4-05, P4-08. |
