# 17 - Observability and developer experience (workstream REPO)

Question asked of every surface: can an operator tell **what is running, why, what is blocked, and what the evidence is**, and can a program consume it (JSON)? Audited tree is 4.17.0+13 (see REPO-01).

## 1. Inventory of observability surfaces

| Surface | Where | Data source | Format | Answers |
|---|---|---|---|---|
| `rcode-tools.cjs` subcommands | `rcode/bin/rcode-tools.cjs:4250` | `.rcode/state.json`, `.planning/**` | **JSON on stdout by default** (`JSON.stringify(result, null, 2)`), errors as text on stderr + exit 1 | state, `progress`, `health`, `milestone-health`, `state-snapshot`, `project-status`, `phase-plan-index`, `audit-uat`, `validate state|config` |
| `rcode doctor` | `cli/doctor.js` (659 lines) | install manifest, package source, state | human text; exit 0/1; **no `--json`** (no match for `--json` in `cli/doctor.js`) | env preflight, install drift, namespace dupes, skill/agent schema compliance, stale/crashed-executor heuristic (`:105-140`) |
| `rcode status/progress` (slash workflows) | `rcode/workflows/status.md`, `progress.md` | `rcode-tools` JSON | LLM-rendered prose | current phase, next step |
| SessionStart / PreCompact hooks | `rcode/bin/rcode-hooks.cjs:1199,460` | state.json, memory bank | one-line `systemMessage`, `HANDOFF.json` | where am I (for the LLM) |
| Memlog | `rcode/bin/lib/memlog.cjs`, `.planning/MEMLOG.md` | LLM-initiated `memlog append` | Markdown table, append-only | decisions/overrides/blockers as they happen (only if the workflow/LLM logs them) |
| Cost/token logs | `rcode-hooks.cjs:746-780` -> `<project>/.rcode/telemetry/cost.jsonl`; `:1154-1195` -> `~/.rcode/logs/token-usage.jsonl` | Stop-hook payload `usage` | JSONL | tokens per response |
| Decision log | `state add-decision` -> `state.decisions[]` + `~/.rcode/decisions.jsonl` (cross-project) | explicit calls | JSON/JSONL | decisions that stuck |
| Dashboard "Diwan/Majlis" | `server/dashboard.js` (:7717), `server/lib/scanner.js`, Preact client | `.rcode/**`, `.planning/**` (read-only scan, mtime-signature cache) | HTML + JSON APIs (`/api/state|files|file|agents|hierarchy|memory`, `/health`) | phases/sprints/stories board, blockers, decisions, memory freshness |
| Orchestrator | `server/orchestrator.js` (:7718) | in-memory PTY sessions; `~/.rcode/orch-history.json` | JSON APIs (`/api/sessions|history|runners|status`), WebSocket terminal stream | which agent CLI sessions are running/blocked/done |
| Stats/report skills | `rcode/workflows/stats.md`, `session-report.md`, `forensics.md`, `health.md`, `audit-*.md` | state + git | LLM prose | retros, forensics |

## 2. Findings

### REPO-20 `rcode-tools` JSON-by-default is a real machine interface; text mixed into the same stdout in some commands
- Classification: Implemented but insufficiently tested
- Path(s): `rcode/bin/rcode-tools.cjs:4250`, `:3641-3670` (`cmdYolo` prints a text line at `:3669` then returns an object), `rcode/bin/rcode-tools.cjs:4055-4110` (progress/state-snapshot/milestone-health/health cases), `rcode/bin/lib/progress.cjs:22` (`--raw`)
- Evidence: Final line of `main()` prints the result object as pretty JSON; callers pipe it through `node -e JSON.parse` in workflows (`execute.md:689`). Counter-example: `cmdYolo` calls `console.log('Yolo mode: enabled ...')` and then the dispatcher prints JSON too, so stdout is two documents (text + JSON), unparseable as a single JSON value. Some branches (`console.log(r.__raw); return;`, `memlog`, `uat render-checkpoint`) emit raw text instead. Errors are plain text (`rcode-tools error: <msg>`), not JSON, and `--json` is not a flag (output is always JSON where it is JSON).
- Test evidence: `test/cli-subcommand-parity.test.cjs` (names), `rcode/bin/lib` unit tests; no test asserting "stdout is a single JSON document" across subcommands.
- Maturity / limitations: Good enough for LLM consumption; fragile for CI/tooling consumers. No schema for outputs (only `validate state|config` for inputs: `cli/lib/schemas.cjs`, `rcode/config/model-profiles.schema.json`).
- Architectural consequence: The tool CLI is the closest thing to an API; it has no versioned contract.
- Confidence: high

### REPO-21 "What is running": only the PTY orchestrator knows; host Task subagents are invisible to rcode
- Classification: Partially implemented
- Path(s): `server/orchestrator.js:239-272,480-515,857-866`, `server/lib/html/client/orchestrator.js`
- Evidence: Running sessions are an in-memory `Map` (`sessions`, `:239`); `GET /api/sessions` lists them with status `running|blocked|done|exited|stopped|error` and `lastOutputAt`; "blocked" is inferred from scrollback: idle beyond `BLOCKED_IDLE_MS` and the last ~12 visible lines look like a question (`[y/n]`, "Do you want", "Enter to select", a "1. ... 2. ..." list, trailing `?`, `❯`), `looksBlocked`/`classifyStatus` (`:480-515`; tail window 2,000 chars `:470`). History persists on exit only (`persistRun`, `:257-272`, max 200 rows, `HISTORY_MAX` `:242`). For work launched inside a normal Claude Code session (Task subagents, background tasks) rcode records nothing at spawn time: no run id, no "agent X started on plan Y" event; `state.json` gets `executions[]` entries only at phase end (`state record-execution`, `execute.md:926`).
- Test evidence: `test/dashboard-e2e.test.cjs`, `dashboard-boot.test.cjs` (boot/endpoint level; orchestrator classification not located by name).
- Maturity / limitations: Heuristic text matching on terminal scrollback; breaks with localization, theme changes or different CLIs. In-memory sessions are lost on orchestrator restart.
- Architectural consequence: There is no authoritative run/attempt ledger; "running" is a property of an external process, not a recorded rcode fact.
- Confidence: high

### REPO-22 "Why" and "evidence": decisions and memlog exist but depend on the LLM remembering to write them; dashboard evidence view is partial
- Classification: Partially implemented
- Path(s): `rcode/bin/lib/memlog.cjs:1-80`, `rcode/bin/lib/state-decisions.cjs:99-150`, `server/lib/scanner.js:130-150`, `rcode/bin/lib/progress.cjs:132,199`, `rcode/workflows/execute.md:43-44`
- Evidence: The memlog is explicit about its contract ("one line per event, appended AS THE WORK HAPPENS", append-only, `:1-25`), but entries are written only where a workflow tells the LLM to run `memlog append` (e.g. "Execution started for phase N", `execute.md:44`). The dashboard refuses to show done stories unless the phase's VERIFICATION.md says `status: passed` (`scanner.js:137-147`, "no green checkmark with zero independent evidence"), and `progress` reports phases with VERIFICATION.md on disk but not complete (`progress.cjs:199`): these are real evidence-based views. Not found: dashboard/scanner reading `MEMLOG.md`, `cost.jsonl`, or `~/.rcode/logs/token-usage.jsonl` (no matches in `server/lib/scanner.js` or `server/lib/api.js` for memlog/cost/telemetry/token-usage). Blockers shown are those recorded in `state.blockers[]` (`scanner.js:383-440`).
- Test evidence: `test/state-digest.test.cjs`, `memory-*` tests under `test/`; dashboard truthfulness behavior not located by test name.
- Maturity / limitations: Evidence for "why was this decided" and "what did it cost" exists on disk but is not surfaced anywhere; evidence for "what happened" is git history + artifacts, which is the most reliable source.
- Architectural consequence: Observability is artifact-derived (good: survives crashes) but event-sparse (no timeline of agent actions).
- Confidence: high

### REPO-23 Cost and token telemetry: two writers, unverified payload fields, hard-coded prices, no reader
- Classification: Partially implemented
- Path(s): `rcode/bin/rcode-hooks.cjs:746-780` (`costTrack`), `:1154-1195` (`stopHandler`), `rcode/templates/settings-hooks.json` (Stop hooks: `stop-verify`, `cost-track`, `stop`)
- Evidence: Both `cost-track` and `stop` read `input.usage` from the Stop payload (`:752`, `:1167`) and write to different files (`<cwd>/.rcode/telemetry/cost.jsonl` vs `~/.rcode/logs/token-usage.jsonl`), so with the shipped template each response may be logged twice. `stop` computes `cost_usd` with hard-coded $3/$15 per million tokens (`:1177-1180`) regardless of configured model. If the host's Stop payload has no `usage` field the code silently exits 0 (`:752-755`); whether it does is external and **Unable to verify**. `stop` also reads `input.response` for hedging detection (`:1157`), same uncertainty. No command or dashboard view aggregates these logs (searched `cli/`, `server/`).
- Test evidence: `test/cost-track-hook.test.cjs` (feeds synthetic payloads).
- Maturity / limitations: Possibly dead telemetry in production if the payload shape differs; at best write-only logs.
- Architectural consequence: "Token diet"/cost claims in later releases (4.19.0 `doctor --tokens`) cannot be validated from this tree; there is no continuous measurement loop in HEAD.
- Confidence: medium

### REPO-24 Logging in code is unstructured console output; no log levels, no run correlation
- Classification: Documentation or prompt only (for any structured logging); Implemented (ad-hoc stderr)
- Path(s): `cli/install.js` (~100+ `console.log/error` sites), `rcode/bin/rcode-hooks.cjs`, `server/orchestrator.js:917-925`
- Evidence: All CLIs print decorated text; hooks print to stderr and swallow errors by design ("fail open"), with a circuit breaker file in `os.tmpdir()` as the only operational state (`rcode-hooks.cjs:1250-1300`). `rcode-observability-auditor` agent exists to *audit* silent failures in workflows (`rcode/agents/rcode-observability-auditor.md`, described as "Audit-only - never adds instrumentation") - i.e. observability is treated as a lint target for markdown workflows, not as a runtime feature. Workflow bash is littered with `2>/dev/null || echo ...` patterns (e.g. `execute.md:57,334,352,361`) that the project itself has had to hunt down (`record-execution` previously ended `2>/dev/null || true`, "which is how a project reached 35 executed sprints with executions:0", `execute.md:931-934`, and the `install-hooks.cjs:476-480` comment on the pre-commit block ("A swallowed sync is how a project reaches 35 executed sprints with executions:0")).
- Test evidence: none found for log format.
- Maturity / limitations: Failures are mostly visible only if the LLM relays them.
- Architectural consequence: Silent-failure risk is structural: an advisory hook that crashes 3 times turns itself off for the session without a persistent record.
- Confidence: high

### REPO-25 Dashboard truthfulness and trust model
- Classification: Implemented but insufficiently tested
- Path(s): `server/dashboard.js:100-170`, `server/lib/scanner.js:130-150,676-720`, `server/lib/view-only.js:1-35`, `server/orchestrator.js:95-140`
- Evidence: Dashboard GET-only, loopback, same-origin guard on `/api/orch-token`; scan results cached by an mtime+size signature over `state.json`, `config.yaml`, `HANDOFF.json`, `context/active.md`, `board-overrides.json` and every `.planning/**/*.md` (`scanSignature`, `:678-700`). Story status derives from artifact evidence, not state alone. See REPO-14 in `02-current-architecture.md` for the orchestrator's privileged write path (`--dangerously-skip-permissions`, `view_only` off by default).
- Test evidence: `dashboard-boot.test.cjs`, `dashboard-e2e.test.cjs`.
- Maturity / limitations: The client loads xterm from jsDelivr (REPO-08), so the terminal panel needs network.
- Architectural consequence: The dashboard is a good read model of files; it is not an event stream and cannot show in-flight activity of host-run subagents.
- Confidence: high

## 3. Developer experience (DX)

### REPO-26 Onboarding path and first-run friction
- Classification: Partially implemented
- Path(s): `cli/install.js:1099-1115` (dirty: adds `/rcode-init` as "THE first command" line, #1085), `cli/install.js:1747-1870` (wizard), `docs/getting-started.md`, `cli/postinstall.js:127-165` (welcome text), `rcode/references/auto-init-guard.md`
- Evidence: Two install modes (global via postinstall, per-project via `rcode install`) and an `auto-init-guard` reference (dirty in the working tree, #1086) reflect an ongoing first-run fix on this very branch (`fix/first-run`). The welcome text in `postinstall.js:131-165` tells users to say phrases ("scaffold a new project", "create a PRD", ...) and links to `github.com/hanzlahabib/rcode` while `package.json` repository is `hanzlahabib/rihal-code` (naming drift). Install defaults to **every detected IDE** under `--yes`/non-TTY (`install-ide.cjs`), which writes into multiple editor directories without a prompt. Install does not require a clean git tree and writes into tracked files (`CLAUDE.md`, `.gitignore`, `.git/hooks/pre-commit`).
- Test evidence: `test/install-batch5-regressions.test.cjs` (dirty, new first-run cases), `install-matrix.test.cjs`.
- Maturity / limitations: Many commands (117) and four overlapping entry notions (`/rcode-do` router, `/rcode-init`, `/rcode-help`, `/rcode-next`) compete for "start here".
- Architectural consequence: DX debt is concentrated in discoverability and naming (rihal/rcode, rcode-/bare commands), not in the core mechanics.
- Confidence: medium

### REPO-27 Developer loop for contributors
- Classification: Partially implemented
- Path(s): `package.json:9-19`, `scripts/dogfood-check.sh`, `scripts/sync-bin.sh`, `.github/workflows/test.yml`, `CLAUDE.md` (repo rules)
- Evidence: `node --test` zero-config runner, 87 test files; `pnpm dogfood` runs regression gates; contributors must `scripts/sync-bin.sh` after editing `rcode/bin` or the repo's own agent runs a stale copy (the drift gate fails otherwise); workflows/references drift is not gated (REPO-02). The repo's own `CLAUDE.md` imposes hard rules (no push without approval, scopes whitelist for commits with ~100 allowed scopes, 1000-line cap) that four code files exceed.
- Test evidence: CI matrix; `test/compliance.test.cjs`, `agent-size-budget.test.cjs`, `agent-description-budget.test.cjs`.
- Maturity / limitations: Tooling exists to keep the package self-consistent (registry parity tests are a strength).
- Architectural consequence: Contributor experience depends on the maintainer's conventions being known; no `pnpm lint`/typecheck.
- Confidence: medium

## 4. Gap list against "running / why / blocked / evidence"

| Question | Available today | Gap |
|---|---|---|
| What is running? | PTY sessions in dashboard (heuristic); `state.current_phase/sprint`; git log | No run/attempt ledger; host-spawned subagents not recorded at start; orchestrator state in memory |
| Why was it started/decided? | `state.decisions[]`, `MEMLOG.md`, `HANDOFF.json`, git commits | Writes depend on LLM; not shown in dashboard |
| What is blocked? | `state.blockers[]`; orchestrator "blocked" by terminal-text heuristic | No structural blocked reason from workflow gates (gate output is prose: "STOP") |
| Evidence of completion | VERIFICATION.md + falsification stamp; dashboard evidence gating; `progress` mismatch warning | Stamp is unauthenticated text; completion not enforced at write time (REPO-16) |
| Cost | cost.jsonl / token-usage.jsonl (if payload has `usage`) | Not aggregated, hard-coded price, possibly empty |
| Machine-readable | `rcode-tools` JSON; dashboard `/api/*` | `doctor` text only; no versioned schema; mixed text/JSON in some commands |

## 5. Unknowns
- Whether the host's Stop/PostToolUse payloads include `usage`, `response`, `changed_files`.
- The dashboard UI's actual rendering of blockers/decisions (client modules under `server/lib/html/client/` were not read in full).
- `rcode doctor`'s full output on a real project (not executed; requires `node_modules` from `pnpm install`).
- Contents of `docs/HOOKS-AUTO-HEAL.md`, `docs/AUTO-HEAL-CADENCE.md`, `docs/state-and-recovery.md` (not read; may describe intended behavior beyond what is verified above).
