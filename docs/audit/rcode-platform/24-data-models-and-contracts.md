# 24 - Data models and contracts

> Caveat: shapes are taken from the pre-diet tree (4.17.0+13). Part A transcribes **existing** schemas as read in the workstream docs (field lists are as cited; they were not re-derived by running code, except where noted). Part B proposes **new** contracts, reusing Part A fields and names verbatim wherever they overlap (project rule: no mixed naming). Nothing in Part B exists yet.

## Part A - Existing schemas (reuse, do not rename)

### A1 `.rcode/state.json` (REPO-10, MEM-22; writers `state-io.cjs`, `state-*.cjs`)

```ts
interface RcodeState {                      // schema_version stamped on every write (state-io.cjs:185-200)
  schema_version: number;                   // writeState defaults 1; migrateState produces 2; schema-status hard-codes 1 (MEM-22 drift)
  version: string; project: string | null; created: string; updated: string;
  current_phase: string | number | null; current_plan: string | null;
  current_sprint?: unknown; model_profile: ModelProfileName;
  milestone: unknown; milestones?: unknown[];
  phases: PhaseRecord[];                    // real sprint statuses live in phases[].sprints[]
  sprints: unknown[];                       // top-level list diverged from phases[].sprints (MEM-22)
  plans?: unknown[]; executions: ExecutionRecord[];
  decisions: unknown[]; blockers: unknown[]; council_sessions: unknown[];
  chains?: unknown[]; workstreams?: unknown[]; active_workstream?: string | null;
  last_session?: unknown; velocity_history?: unknown[];
  _seeded_stub?: true;                      // cleared by writeState when project graduates (#681)
}
type PhaseStatus = 'planned' | 'executing' | 'executed' | 'complete' | 'blocked';  // PHASE_STATUS_ENUM, state-io.cjs:43; 'completed' aliased
interface PhaseRecord { number: number | string; id?: string; name: string; status: PhaseStatus; status_updated?: string; sprints?: unknown[]; }
interface ExecutionRecord {                 // state-decisions.cjs:103-109; NO plan_id, NO status (RAES-57)
  plan: string; tasks: number; duration_ms: number | null; commit_hash: string | null; committed_at: string;
}
```

Observed vocab drift to normalise later (not rename now): running = `executing` | sprint `active` | story `in_progress`; complete = `complete` | `completed` | `done` (MEM-22).

### A2 `rcode/team.yaml` agent entry (RAES-20/29; test-joined to files)

```ts
interface TeamEntry {
  id: string;                  // e.g. rcode-waleed; must equal file stem (RAES-22 violated for code-fixer/code-reviewer)
  name: string; role: string; authority_level: string;
  file_path: string;           // rcode/agents/<id>.md
  skill_path?: string;         // rcode/skills/agents/<x>
  domain_keywords: string[]; description: string;
}
```

### A3 Agent frontmatter (all 46 files; RAES-21)

```ts
interface AgentFrontmatter { name: string; description: string; tools: string /* "Read, Grep, ..." PascalCase */; color: string }
```

Flat `key: value` only; read by the harness and by regex readers (`^name:`, `^tools:`), so structured data must not go here (RAES-28).

### A4 Command and skill frontmatter (RAES-30)

```ts
interface CommandFrontmatter { name: string; description: string; 'argument-hint': string; 'allowed-tools': string; triggers?: string; 'not-for'?: string }
interface SkillFrontmatter { name: string; description: string; triggers?: string[]; 'user-invocable'?: boolean; internal?: boolean;
  metadata?: unknown; 'argument-hint'?: string; 'allowed-tools'?: string; 'not-for'?: string; license?: string; version?: string; }
```

### A5 SPRINT.md frontmatter consumed by wave tooling (RAES-08/09; execute-sprint.md:19-32)

```ts
interface SprintFrontmatter { depends_on?: string[]; wave?: number; files_modified?: string[]; owner?: 'haitham'|'hanzla'|'omar'|'waleed'|'yousef';
  autonomous?: boolean; sequential?: boolean; /* new, optional: */ max_attempts?: number; deadline?: string; verify?: string[] }
```

### A6 VERIFICATION.md frontmatter (execute.md:835-848; state-lifecycle.cjs:456-520)

```ts
interface VerificationFrontmatter { status: 'passed' | 'failed' | 'human_needed' | string; falsification?: 'upheld' | 'human-accepted' | string }
```

### A7 Other existing files (reuse)

| File | Shape (as read) | Source |
|---|---|---|
| `.rcode/telemetry/cost.jsonl` | `{ts, input_tokens, output_tokens, cache_*?}` per Stop | SEC-31 |
| `~/.rcode/logs/token-usage.jsonl` | adds `cost_usd` at fixed $3/$15 per Mtok (to be merged, P1-07) | SEC-31 |
| `~/.rcode/decisions.jsonl`, `.planning/MEMLOG.md` | one-line append records; the proven append pattern | MEM-10 |
| `.rcode/HANDOFF.json` | two incompatible writers: pause-work (`blocking_constraints`, `uncommitted_files`, `next_action`) vs pre-compact (`incomplete_tasks`, `recent_commits`) | MEM-11 |
| `rcode/config/model-profiles.json` | `profiles{quality,balanced,budget,inherit}`, `model_aliases`, `model_overrides`, `runtime_compatibility` | RT-05 |
| `~/.rcode/orch-history.json` | dashboard runs keyed by `storyId` only, cap 200 | RAES-05 |
| `.rcode/config.yaml` | model_profile, model_override, workflow.*, memory_inject_budget, dashboard.view_only, ... | multiple |

## Part B - New contracts (TypeScript-style; JSON on disk; validated by zod in `doctor`)

### B0 Conventions and versioning

- Every persisted record carries `schema_version: number` (integer, per record type). Additive changes (new optional field) do not bump; removing/renaming/retyping bumps and ships a migrator or a fold-time upgrader.
- Ledger events are immutable; the fold upgrades old versions in memory, never rewrites the file.
- Unknown fields are preserved on read and ignored; unknown `type` is skipped with a warning (forward compatibility).
- Output envelope for every `rcode-tools` JSON command (P1-02): `{ ok: true, data, schema_version, warnings? } | { ok: false, error: { code, message, details? }, schema_version }`; exactly one JSON document on stdout.
- Ids: `run_id` = `YYYYMMDD-HHMMSS-<4hex>`; `task_id` = existing plan/sprint id (`NN-MM`, reuse `resolve-id` grammar, state-ids.cjs); `event_id` = `<run_id>:<seq>`.
- Frontend/dashboard types mirror these exactly (`T | null` is `T | null`).

### B1 Run ledger events

```ts
type EventType =
  | 'run_started' | 'run_finished' | 'run_cancelled'
  | 'task_ready' | 'task_claimed' | 'task_heartbeat' | 'task_reported' | 'task_verified' | 'task_failed' | 'task_cancelled'
  | 'gate_recorded' | 'approval_requested' | 'approval_granted' | 'approval_denied'
  | 'budget_exceeded' | 'adapter_event' | 'tracker_event_queued' | 'tracker_event_sent';

interface RunEventBase {
  schema_version: 1; event_id: string; run_id: string; seq: number; ts: string /* ISO */;
  type: EventType; actor: { kind: 'orchestrator'|'worker'|'verifier'|'human'|'adapter'|'tool'; id: string; session_id: string | null };
}
interface RunStarted extends RunEventBase { type: 'run_started'; phase: string; workflow: string; workflow_version: string; /* package version, RAES-59 */
  base_sha: string; branch: string; budget: Budget; adapter: AdapterName; protected_branch_consent: boolean }
interface TaskClaimed extends RunEventBase { type: 'task_claimed'; task_id: string; attempt: number; idempotency_key: string /* plan_id + base_sha */;
  lease_until: string; worktree: string | null; branch: string | null; files_claimed: string[] }
interface TaskReported extends RunEventBase { type: 'task_reported'; task_id: string; attempt: number; result_path: string; commits: string[]; claimed_status: 'done'|'failed'|'checkpoint' }
interface GateRecorded extends RunEventBase { type: 'gate_recorded'; evidence_path: string; evidence_sha256: string; gate: string; exit_code: number | null }
interface TaskVerified extends RunEventBase { type: 'task_verified'; task_id: string; evidence: string[] /* evidence_path */; granted_by: 'rcode-tools'|'human' }
interface TaskFailed extends RunEventBase { type: 'task_failed'; task_id: string; attempt: number; class: 'retryable'|'permanent'|'needs_human'; reason: 'crash'|'lease_expired'|'rate_limited'|'gate_failed'|'invalid_output'|'conflict'|'cancelled'|'other'; detail: string }
interface BudgetExceeded extends RunEventBase { type: 'budget_exceeded'; limit: keyof Budget; value: number }
```

Task state is a fold, not a stored field: `pending -> ready -> leased -> reported -> verified | failed | cancelled`; `blocked` = unmet deps or pending approval; leases expire at `lease_until` without a heartbeat.

### B2 Budget, lease, approval

```ts
interface Budget { max_phases: number | null; max_spawns: number | null; max_wall_clock_s: number | null; max_output_bytes: number | null;
  max_parallel: number /* default 4: wave-design.md "Default 4 ... Max 5" */; min_free_disk_mb: number | null }
interface Lease { task_id: string; attempt: number; owner_session: string; host: string; pid: number | null; lease_until: string }
interface ApprovalRecord {                       // push approvals are human-created files, never agent-written
  schema_version: 1; kind: 'push'|'protected_branch_commit'|'deploy'|'spend'|'other';
  branch: string; head_sha: string; granted_by: string; granted_at: string; expires_at: string; note: string | null }
```

### B3 Gate definition and evidence record

```ts
interface GateDefinition { id: string; argv: string[]; cwd: string; timeout_s: number; required_for: Array<'task'|'phase'|'ship'>;
  parser: 'exit-only'|'junit'|'tap'; max_output_bytes: number }
interface EvidenceRecord {                       // written only by rcode-tools gate run; path denied to agents (P2-02)
  schema_version: 1; gate: string; argv: string[]; cwd: string; exit_code: number | null; signal: string | null; timed_out: boolean;
  started: string; ended: string; git_head: string; tree_dirty: boolean; stdout_tail: string /* <=4 KB */; stdout_tail_sha256: string;
  versions: { node: string; package_manager: string | null }; artifacts: Array<{ path: string; sha256: string }>;
}
interface CompletionGrantCheck { required_gates: string[]; missing: string[]; stale_head: string[]; verification_status: string | null;
  falsification: { recorded_by_tool: boolean; session_differs_from_verifier: boolean } | null; human_needed_open: number; allowed: boolean; unverified: boolean }
```

### B4 Task envelope and result (runtime contract; RT-03, docs/09 s4)

```ts
interface TaskEnvelope { schema_version: 1; run_id: string; task_id: string; attempt: number; plan_path: string; cwd: string; branch: string; base_sha: string;
  prompt_path: string; permission_profile: 'read-only'|'workspace-write'|'bypass-isolated'; model: string /* explicit id from config */;
  deadline: string | null; result_path: string; files_claimed: string[] }
interface TaskResult { schema_version: 1; task_id: string; attempt: number; status: 'done'|'failed'|'checkpoint'; commits: string[]; summary_path: string | null;
  verification_refs: string[]; usage?: { input_tokens: number; output_tokens: number; cache_read?: number; cache_write?: number }; error?: { code: string; message: string } }
```

`bypass-isolated` only inside a disposable worktree/container (SKILL.md:68-76). `usage` optional (Unable to verify provider payloads).

### B5 RuntimeAdapter and capabilities

```ts
type AdapterName = 'inline' | 'local-process' | 'herdr';
interface Capabilities { available: boolean; reasons: string[]; transport: 'headless'|'pane'|'api'|'inline'; structuredResult: boolean; eventPush: boolean;
  interactiveInput: boolean; resume: 'native'|'reconstruct'|'none'; permissionModes: string[]; maxParallel: number; usageReporting: 'exact'|'estimate'|'none';
  warnings: string[] /* e.g. herdr integration outdated (RT-08) */; versions: Record<string,string> }
interface RuntimeAdapter {
  discoverCapabilities(): Capabilities;                       // never throws
  startTask(env: TaskEnvelope): Promise<{ ref: string }>;
  getState(ref: string): { state: 'starting'|'working'|'blocked'|'done'|'failed'|'unknown'; confidence: 'structured'|'screen'|'none'; since: string };
  collectArtifacts(ref: string): Promise<TaskResult | null>;  // reads result.json; never parses terminal text
  cancelTask(ref: string): Promise<void>;
  recoverSession(ref: string): Promise<{ recovered: boolean; resumeSupported: boolean; lostWork: string[] }>;
}
```

Cancellation must propagate to the worker process (owner rule); `startTask` returns after readiness handshake (`herdr agent start` semantics), not after a fixed sleep.

### B6 Agent spec sidecar (extends `TeamEntry`, validated by a strict schema test; RAES-28)

```ts
interface AgentSpec extends TeamEntry {
  spec_version: 1; model_tier: 'quality'|'balanced'|'budget'|'inherit';
  modes: Array<{ name: 'advisory'|'executor'; tools: string[]; permissions: ToolPolicy }>;   // five personas are dual-mode (RAES-27)
  permissions: ToolPolicy; owns: string[]; never: string[];
  routing: { keywords: string[]; owner_eligible: boolean; path_globs: string[] };            // generates council-panel AGENT_IDS, VALID_OWNERS, classify-plan
  memory_scope: Array<'project'|'run'|'session'>; inputs?: string[]; outputs?: string[];
}
interface ToolPolicy { write: false | string[] /* path globs */; shell: 'none'|'readonly'|'full'; spawn: boolean }
```

Frontmatter stays flat (`name, description, tools, color`, optionally scalar `model_tier`, `spec_version`).

### B7 Tracker adapter (Project OS) and outbox

```ts
interface ExternalRef { system: 'project-os'|'github'; task_id: string; project_id?: string }   // new optional plan frontmatter: external_ref
interface TrackerEvent { schema_version: 1; idempotency_key: string /* hash(task_id, phase, step, content_digest) */; op: 'note'|'evidence'|'finish'|'block'|'claim';
  external_ref: ExternalRef; payload: unknown; state: 'queued'|'sent'|'parked_approval_required'|'failed'; attempts: number; created_at: string }
interface TrackerState { changes_since_cursor: string | null; last_agent_whoami: string | null }    // stored in state/ledger; no credentials
```

Status mapping (single table, rcode authoritative for engineering status, tracker for business status; no two-way edits of one field): rcode `reported` -> Project OS note + evidence; rcode gates green -> `task_finish`; `task_verify` human only. Project OS tool facts verified from schemas: `idempotencyKey` on writes; `task_add_verification_evidence` evidence kinds COMMIT, PULL_REQUEST, DEPLOYMENT, TEST_REPORT, LIVE_URL, REVIEW, MANUAL_CONFIRMATION, OTHER and moves verification to PENDING; `task_verify` status VERIFIED|FAILED; `changes_since` takes `since` (ISO or previous cursor).

### B8 Integration/tool-role descriptor (docs/14, 18)

```ts
interface IntegrationDescriptor { id: string; kind: 'mcp'|'cli'|'rest'; roles: string[] /* docs.lookup, web.search, browser.inspect, code.index, seo.keywords */;
  detect: { mcp_tool_prefix?: string; binary?: string }; auth: 'host-managed'; write: boolean; cost_confirm: boolean }
```

### B9 Compatibility matrix for migrations

| Record | Old reader on new file | New reader on old file |
|---|---|---|
| state.json | additive fields ignored (existing pattern) | `migrateState` unchanged; ledger absent = legacy mode |
| ledger | n/a (new) | fold upgrades by `schema_version` |
| SPRINT frontmatter | new keys optional, ignored by old tools | defaults apply |
| team.yaml | extra keys ignored by line parsers in tests only if flat; AgentSpec fields are nested so old regex parsers must be updated in the same change (RAES-28) | n/a |
| HANDOFF.json | reader accepts both legacy shapes (P0-03) | |
