# 10 — Project OS integration (RT-13..RT-15)

Audit date 2026-11-27. Method constraint: NO Project OS tool was called (read or write). Everything about Project OS below is inferred from (1) tool NAMES visible in this session's tool list and (2) the MCP server's published instruction text shown in the session. Treat as hypothesis until validated against the Project OS tool schemas.

## 1. Existing integration in the repo

### RT-13 No rcode <-> Project OS integration exists
- Classification: Not implemented
- Path(s): `grep -rIil 'project-os|projectos'` over repo excluding node_modules/.planning/temp/.git/docs -> no hits; same grep over docs/ and README.md -> no hits (docs/audit/ files written by this audit may match later).
- Evidence: zero references in cli/, rcode/, server/, test/, templates. rcode's only external-work-tracker integration is GitHub: cli/github-sync.js, cli/lib/github*.cjs, workflows export-to-github (rcode/modules/execution.yaml lists `export-to-github.md`).
- Test evidence: none found
- Maturity / limitations: Project OS appears only in the owner's environment, not in the product.
- Architectural consequence: any integration must be additive and optional (OSS users have no Project OS). The existing GitHub-sync pattern (CLI + lib, ADR 0001-github-sync-as-cli.md) is the precedent for a tracker adapter.
- Confidence: high

## 2. Inferred Project OS surface (names/descriptions only)

Visible tools (grouped, from tool list): identity/entry `agent_whoami`, `work_start`; queue/execution `project_get_work_queue`, `task_next_and_start`, `task_finish`, `task_complete`, `task_block`, `task_unblock`, `task_assign/unassign`, `task_execution_history`; task content `task_create(_batch)`, `task_update(_batch)`, `task_note_batch`, `task_add_note`, `task_add_evidence`; verification `task_verify`, `task_add_verification_evidence`; knowledge `artifact_create_text|upload|finalize_upload|get|link|list|list_versions|move|update_text`, `finding_create|list|update`, `comment_*`, `sop_get|list`; planning/portfolio `project_*`, `milestone_*`, `outcome_*`, `campaign_*`, `portfolio_snapshot`, `team_workload`, `member_list`; sync `changes_since`, `activity_log|list`; also `prospect_*` (outreach/SEO domain).

Server instruction text (visible in session): "Start with work_start (or agent_whoami), then task_next_and_start -> work -> task_finish; poll changes_since instead of re-listing. Answers are { ok, data | error, warnings, requestId }. APPROVAL_REQUIRED = saved as a proposal for the owner; do not retry. Pass a unique idempotencyKey on every change. Lists return summaries (limit/cursor/fields)." Also a prompt `agent_playbook` exists (not read).

Inferred semantics (all Unable to verify, each from a name):
- Project OS has an agent identity model (`agent_whoami`, `task_assign`) and per-agent work claiming (`task_next_and_start` atomically picks and starts).
- It has an approval gate: some mutating calls return `APPROVAL_REQUIRED` and become owner proposals; the human, not the agent, closes/verifies (the SerpUp sibling server says explicitly writes "never approve, verify or close a task").
- `task_verify` and `task_add_verification_evidence` imply verification is a first-class, separate state from `task_finish`.
- Idempotency keys and `changes_since` imply a retry-safe, incremental-sync design suitable for an external orchestrator.

### RT-14 Inferred inbound/outbound contract (proposal)
- Classification: Unable to verify (contract inferred from names)
- Path(s): session tool list; MCP server instruction text; rcode counterparts: rcode/bin/lib/state-*.cjs (state.json), `.planning/` phase/sprint/SUMMARY/VERIFICATION artifacts, rcode/templates/verification-report.md
- Evidence: see section 2.
- Test evidence: none (no code)
- Maturity / limitations: Names alone cannot show required fields, state machine, permission scoping, or whether `task_finish` auto-requests verification.
- Architectural consequence: proposed boundary below.
- Confidence: low-medium

Proposed responsibility split:

| Concern | Owner | Notes |
|---|---|---|
| Business task, priority, due date, assignee, approval to start/close | Project OS | rcode never changes priority; it can propose via comment/finding |
| Engineering plan: phases/sprints, acceptance criteria, file-level steps, deviations | rcode (`.planning/`, state.json) | derived from, and linked to, a Project OS task id |
| Worker lifecycle (sessions, panes, headless processes, cancel/recover) | Runtime adapters (doc 09) | neither Project OS nor rcode core spawns processes directly |
| Verification: running checks, producing evidence | rcode verifier + hooks | evidence uploaded to Project OS; verdict (`task_verify`) stays with a human/owner unless Project OS policy allows agent verify |
| Durable engineering artifacts (PLAN, SUMMARY, VERIFICATION) | git repo | Project OS stores links/summaries (`artifact_link`, `task_add_evidence`), not source of truth |
| Findings from audits | rcode produces, Project OS stores (`finding_create`) | optional mapping from rcode audit severities |

Inbound (Project OS -> rcode), pull-based, via an adapter implemented as an MCP client or REST client:
1. `work_start`/`project_get_context`/`project_get_work_queue` -> candidate tasks.
2. `task_next_and_start` (claim) -> task envelope {task_id, title, description, acceptance, project_id, labels}.
3. rcode maps to a phase/sprint plan: `.planning/phases/<n>/` with `external_ref: {system:'project-os', task_id}` in plan frontmatter (new field; Not implemented today).

Outbound (rcode -> Project OS), push at defined checkpoints only:
- progress: `task_add_note`/`task_note_batch` (phase started, wave merged, blocker); `task_block` with reason on stuck gates.
- evidence: `task_add_evidence` (commit SHAs, PR URL, SUMMARY excerpt); `task_add_verification_evidence` (test run output, VERIFICATION.md verdict, coverage); `artifact_link`/`artifact_create_text` for long docs.
- completion: `task_finish` only after rcode verification passes; `task_verify`/`task_complete` left to the human unless the owner enables it.
- Every write carries a deterministic `idempotencyKey` = hash(task_id, rcode phase, step, content digest) so a resumed orchestrator replays safely. `APPROVAL_REQUIRED` is handled as "park and report", never retried.
- Read loop: `changes_since` cursor stored in rcode state to detect reprioritisation/cancellation; on cancel, adapter `cancelTask`.

Failure rules: Project OS unreachable -> rcode continues locally, queues outbound events in `.rcode/outbox.jsonl` (new, Not implemented), flushes later; never blocks engineering on tracker availability. Auth/scoping: use the agent identity from `agent_whoami`; rcode stores no tokens (the MCP host owns credentials).

### RT-15 Source-of-truth overlap risk
- Classification: Not implemented (design risk)
- Path(s): rcode/bin/lib/state-lifecycle.cjs, state-io.cjs, state-schema.cjs (state.json schema_version 1/2: rcode-tools.cjs:3790-3793); cli/github-sync.js (existing external sync)
- Evidence: rcode already maintains task/phase status locally and syncs one-way to GitHub; adding Project OS creates a second external status plane with its own states (`task_move`, `task_block`, approval proposals).
- Test evidence: none found
- Maturity / limitations: rcode state has no `external_ref` or sync cursor field in the schemas read (not exhaustively checked).
- Architectural consequence: define one mapping table (rcode phase status <-> Project OS task status) and make rcode state authoritative for engineering status, Project OS authoritative for business status; two-way edits to the same field are forbidden. Drift detection belongs in `rcode doctor`.
- Confidence: medium

## 3. Optionality for OSS users
- Integration lives behind a tracker-adapter interface (GitHub adapter already exists in spirit; Project OS is a second implementation). Default `tracker: none`.
- No Project OS names in core workflows; adapter package or `.rcode/custom/` overlay (see doc 18) carries them.
- The MCP route is host-agnostic: rcode asks the host session for tools named by config, degrading to "skip" when absent (the same pattern verify-work.md:107-133 uses for Playwright MCP).

## 4. Unknowns
- Tool input schemas, required fields, status enums, permission scoping, rate limits (not read; no calls allowed).
- Whether `task_next_and_start` locks across agents; whether `task_finish` triggers verification automatically.
- Contents of the `agent_playbook` prompt.
- Whether Project OS exposes a webhook/push channel (only `changes_since` polling is evident).
