# 20 - Competitor and ecosystem gap analysis (PREFIX PROD)

All external claims verified 2026-11-27 via WebSearch/WebFetch of official docs unless marked. "Unable to verify" = not confirmed from a primary source this session. rcode facts cite repo paths read in this audit. Repo not modified; nothing installed.

Verdict vocabulary: Retain / Improve / Build / Integrate / Delegate to runtime adapter / Avoid.

## 1. What rcode is, architecturally (baseline)

- Markdown corpus (agents/commands/workflows/skills/references) installed into IDE dirs by `cli/install.js`; Node CJS CLI `rcode/bin/rcode-tools.cjs` + `rcode/bin/lib/*.cjs` (state-io, state-schema, phase, roadmap, verify, memory-select/digest/drift, brain, council-panel); `.rcode/state.json` + `.rcode/memory/` as the persisted state (README.md:48-72; rcode/bin/lib listing).
- Execution: the host IDE's agent follows the markdown; subagents only where the host has them (cli/install.js:526-531 says Codex has none).
- Only process-level runtime code: `server/orchestrator.js` (930 lines) spawns whole CLI sessions in a PTY and bridges to a browser; runners other than claude are beta/untested (server/orchestrator.js:1-30, 98-125). Not an agent loop, no message bus (README.md:124).
- Runtime deps: ws (+ optional node-pty); bundled CLI is zero-dep (package.json:67-90).

## 2. Competitor snapshot (primary sources)

| System | What it is | Key architectural facts (verified) | Source |
|---|---|---|---|
| CrewAI | Python library, MIT; Python >=3.10,<3.14 | Crews (role-based autonomous teams) + Flows (event-driven, `start/listen/router`, state persistence `@persist`, `restore_from_state_id`); unified memory (LanceDB default, scoped path tree, LLM-driven consolidation at 0.85 similarity, stored in ./.crewai/memory); checkpointing (JSON default / SQLite, per-event e.g. task_completed, resume + fork with lineage; callables/guardrails not restored without opt-in); task guardrails (function or LLM, chained, `guardrail_max_retries` default 3); `@human_feedback` in Flows and HITL guides; event listeners; MCP via crewai-tools (stdio/SSE/streamable HTTP); tracing UI is commercial AMP | https://github.com/crewAIInc/crewAI ; https://docs.crewai.com/en/concepts/checkpointing ; https://docs.crewai.com/en/concepts/memory ; https://docs.crewai.com/en/concepts/tasks ; https://docs.crewai.com/_llms/en/edge/documentation.md (all 2026-11-27). Latest version: Unable to verify (repo page showed no release). |
| Herdr | Rust terminal multiplexer for AI agents (AGPL-3.0 per main README) | tmux-like panes/tabs/workspaces; agent state (blocked/idle/working) via foreground-process + output pattern detection; persistent detach/reattach incl. ssh; socket API so agents spawn panes, read output, wait on each other; Claude Code, Codex, Droid, Amp, OpenCode tested; Linux/macOS | https://github.com/ogulcancelik/herdr ; https://betterstack.com/community/guides/ai/herdr-ai-agent/ (2026-11-27; multiple forks exist with different licences - verify the specific repo) |
| LangGraph | Graph runtime (Python/JS) | Durable execution = checkpointer + `thread_id`; `interrupt()` + `Command(resume=...)` for HITL; three durability modes ("exit" least durable); needs a DB-backed checkpointer in production; Temporal argues checkpoints are not full durable execution (vendor view) | https://docs.langchain.com/oss/python/langgraph/durable-execution ; https://docs.langchain.com/oss/python/langgraph/interrupts ; https://temporal.io/blog/temporal-langgraph-plugin-durable-execution.md (2026-11-27) |
| Microsoft Agent Framework (AutoGen/Semantic Kernel successor) | .NET + Python SDK, 1.0 GA 2026-04-03 | Graph "Agent Workflows" with streaming, checkpointing, HITL approvals, pause/resume (vendor-stated); stable APIs + LTS commitment; A2A support listed "coming soon" | https://devblogs.microsoft.com/agent-framework/microsoft-agent-framework-version-1-0/ (2026-11-27). AutoGen maintenance status itself: Unable to verify. |
| OpenAI Agents SDK | Python + JS/TS SDK | Agents, handoffs (as tool calls), guardrails (input/output, run alongside loop), sessions, built-in tracing (to OpenAI platform by default per a third-party review), sandbox agents with resumable sandbox sessions (JS marks beta) | https://openai.github.io/openai-agents-python/ ; https://github.com/openai/openai-agents-python (2026-11-27). Release timeline: Unable to verify from primary source. |
| Claude Code (native) | Host runtime rcode targets first | CLAUDE.md memory; skills; subagents (isolated context, summary back); dynamic workflows (script-driven many subagents); cross-session messaging; hooks (script/HTTP/MCP/prompt/subagent on lifecycle events - "guardrails in hooks, instructions are requests not guarantees"); plugins + marketplaces bundle skills/hooks/subagents/MCP; MCP with tool search; agent teams EXPERIMENTAL (env flag; shared task list with file locking, JSON mailboxes under ~/.claude/teams, TeammateIdle/TaskCreated/TaskCompleted hooks; no /resume of in-process teammates, one team per session, no nesting, interactive only - not in -p/Agent SDK) | https://code.claude.com/docs/en/features-overview ; https://code.claude.com/docs/en/agent-teams (2026-11-27). Agent SDK/headless details: only referenced by link in these pages, not read. |
| Codex (OpenAI) | Host runtime | AGENTS.md, skills (official paths $HOME/.agents/skills and .agents/skills; a community guide says ~/.codex/skills - conflict, treat official as authoritative), MCP; subagents: built-ins default/worker/explorer, custom agents as TOML in ~/.codex/agents or .codex/agents, inherit parent sandbox+approvals and cannot override them, `agents.max_concurrent_threads_per_session`, `/subagents` | https://learn.chatgpt.com/docs/agent-configuration/subagents ; https://developers.openai.com/codex/concepts/customization (2026-11-27). Note: rcode's install.js says Codex has no agents surface (L529) - this now looks stale vs Codex docs; Unable to verify which Codex version install.js was tested against (code cites codex-cli 0.139.0 at server/orchestrator.js:~104). |
| OpenHands | Agent platform (SDK + app) | V1 SDK: sandbox (Docker default, process sandbox labelled unsafe), event-sourced state with deterministic replay (per SDK paper), WebSocket event streaming, RemoteConversation via DockerWorkspace. Microagents: Unable to verify | https://docs.openhands.dev/sdk/guides/agent-server/docker-sandbox ; https://arxiv.org/html/2511.03690v1 (2026-11-27) |
| Temporal (reference only) | Durable workflow service | Workflow replay from event history; activities recorded; survives crash/multi-day human wait; determinism + versioning/patching constraints; has AI integrations (OpenAI Agents SDK, Pydantic AI, etc.) | https://docs.temporal.io/ai.md ; https://temporal.io/blog/build-durable-ai-agents-pydantic-ai-and-temporal (2026-11-27) |

## 3. Capability comparison and verdicts for rcode

Legend for rcode column: what the repo actually provides (a=prompt-only, b=executable code, c=external runtime).

| # | Capability | Best-in-class reference | rcode today | Verdict | Rationale |
|---|---|---|---|---|---|
| C1 | State / durability of project-level work | Temporal event history replay; CrewAI/LangGraph checkpoints (https://docs.crewai.com/en/concepts/checkpointing) | b: `.rcode/state.json` + state-io/state-lifecycle libs (rcode/bin/lib); survives process death as files. No mid-sprint resume engine found in lib listing (not exhaustively audited) | Improve | Add per-task/wave checkpoint records in state (task_completed granularity, like CrewAI) in plain JSON; do not build replay/determinism (Temporal-class) |
| C2 | Durable execution of an agent run | Temporal, LangGraph checkpointer | a/c: delegated to IDE session; orchestrator PTY dies with the process (server/orchestrator.js:1-30) | Delegate to runtime adapter | Process durability belongs to herdr/tmux persistence or the host; rcode should only persist intent+results |
| C3 | Handoffs between agents | OpenAI SDK handoffs; CrewAI task context; Claude Code subagent summary return | a: file-mediated (CONTEXT.md / SPRINT.md / SUMMARY.md per README) | Retain | File handoffs are inspectable and git-diffable; add schema validation of handoff files (Improve in `verify.cjs`) |
| C4 | Agent-to-agent messaging | Claude Code agent teams mailbox (experimental), CrewAI/LangGraph | None (README.md:124) | Delegate to runtime adapter | Claude Code agent teams / Codex subagents / herdr socket cover it; experimental status means do not hard-depend |
| C5 | Parallel multi-agent execution | Claude Code subagents+dynamic workflows; Codex subagents; herdr panes | a: workflows tell the host to spawn executors per wave; orchestrator spawns PTY sessions | Delegate to runtime adapter | Define a thin runner contract (cmd, cwd, env, model) - the orchestrator already has `RUNNERS` registry (server/orchestrator.js:98-125); Integrate herdr as one more runner instead of extending PTY code |
| C6 | Human-in-the-loop | LangGraph `interrupt`/`Command`; CrewAI `@human_feedback`; Claude Code permission modes/plan approval | a: checkpoint steps in execute workflow; user is the IDE | Retain | Host HITL is richer than anything rcode could add; keep markdown checkpoints, record decisions in state |
| C7 | Tools / MCP | CrewAI MCP, Claude Code MCP with tool search, Codex MCP | None (rcode ships no tool layer; relies on host) | Avoid (building) / Integrate (docs) | Do not build an MCP layer; optionally expose `rcode-tools` read-only state as an MCP server later (Build, small) so non-Claude hosts get deterministic state access |
| C8 | Memory | CrewAI scoped vector memory + LLM consolidation; Claude Code CLAUDE.md/auto-memory | b/a: git-tracked markdown Memory Bank + digest/select/drift libs (rcode/bin/lib/memory-*.cjs) | Retain (+Improve drift/selection) | Differentiator vs vector stores; CrewAI's consolidation shows the gap is automated dedupe/merge; memory-drift already exists |
| C9 | Event bus / observability | CrewAI event listeners; OpenAI SDK tracing; OpenHands event stream | b: dashboard reads files; memlog.cjs exists (purpose not audited); orchestrator streams terminal only | Build (small) | Append-only JSONL event log for state transitions + dispatches (zero-dep) feeding the Diwan; OpenTelemetry export optional later. Not a message bus |
| C10 | Guardrails / output validation | CrewAI task guardrails with retries; OpenAI SDK guardrails; Claude Code hooks (deterministic) | a/b: verifier/sprint-checker agents (prompt-level); rcode-hooks.cjs opt-in hooks (README.md:184) | Improve | Convert high-value checks to deterministic validators in `rcode-tools` and wire via Claude Code hooks (enforcement, not request - per Claude Code docs); keep LLM judges optional |
| C11 | Runtime isolation / sandbox | OpenHands Docker sandbox; Codex sandbox inheritance; OpenAI sandbox agents | None; orchestrator spawns PTY on host (server/orchestrator.js) | Delegate to runtime adapter | Use host sandbox modes/devcontainers; document, don't build. Security audit of orchestrator is another workstream |
| C12 | Evals | CrewAI/OpenAI tracing+eval ecosystems; LangSmith-style | a/b: structural tests (610 tests, compliance checks); no LLM-behaviour eval harness found | Build (minimal) | Golden-transcript/fixture evals for the 3-4 flagship workflows (plan->execute->verify) using headless host; keep small. Current tests prove files, not behaviour |
| C13 | Workflow definition | LangGraph graphs; CrewAI Flows (`start/listen/router`); MAF graph workflows | a: 131 markdown workflows interpreted by the LLM | Retain | LLM-interpreted workflows are rcode's premise; consider an optional machine-readable step manifest (Improve) so state/CLI can know which step a run is on |
| C14 | Packaging / distribution | Claude Code plugins + marketplaces | b: pnpm dlx installer writing into IDE dirs; also skills copied to ~/.claude/skills | Improve / Integrate | Ship as a Claude Code plugin (skills+hooks+subagents) alongside the installer; plugin namespacing removes the file-copy/uninstall/migration burden (MIGRATIONS.md, install-backup, namespace-migrate libs) - needs a spike |
| C15 | Multi-vendor portability | OpenAI Agents SDK (JS+Py), Codex AGENTS.md/skills | b: IDE converters, uneven tiers (doc 19 PROD-02) | Improve | Standardise on AGENTS.md/skills layout where both Claude Code and Codex read it; mark unsupported hosts explicitly |
| C16 | Terminal multiplexing / agent supervision | Herdr (state detection, socket API) | b: server/orchestrator.js PTY bridge + `looksBlocked()` idle heuristics | Integrate (herdr) / Avoid (grow own) | Herdr already does blocked/idle detection and agent-driven pane control; rcode should call it as a runner. Licence caveat: AGPL-3.0 - integrate as an external process only, never vendor code |
| C17 | Agent definition format | Claude Code subagent .md; Codex TOML agents | a: rcode/agents/*.md (Claude format); no TOML emit for Codex found | Improve | Emit Codex custom-agent TOML from the same source (small generator) now that Codex has subagents (verify) |
| C18 | Typed state/schema | CrewAI Flow state (Pydantic); LangGraph state | b: state-schema.cjs, schemas.cjs (zod in dev build) | Retain | Already deterministic and tested |

## 4. CrewAI deep-dive: what it has that rcode lacks, and adopt vs duplicate

Features rcode lacks (verified CrewAI side, rcode side Not found / prompt-only):
1. Flows: typed, event-driven control flow with persisted, resumable state - rcode has markdown workflows and `state.json`, no executable flow engine (C13/C1).
2. Checkpoint + resume + fork lineage at task granularity (C1).
3. Scoped vector memory with LLM consolidation and background write draining (C8) - rcode deliberately uses git markdown.
4. Event listeners / typed event stream (C9).
5. Task guardrails with automatic retry-with-feedback loop, `guardrail_max_retries` (C10).
6. First-class `@human_feedback` decorator (C6).
7. Tracing/control plane - but that one is commercial (AMP), so not a free gap.

Does adopting CrewAI add value or duplicate?
- Duplicate and wrong-shaped. CrewAI is a Python (>=3.10,<3.14) in-process framework whose agents call LLM APIs itself; rcode's agent loop is the *host IDE* and its distribution is zero-dep Node files. Embedding CrewAI would add a Python runtime + LanceDB dependency, require API keys and a second LLM loop that competes with Claude Code's own (and loses its permission/hooks/sandbox), and would contradict README's "no agent framework" stance. Guardrails/memory semantic in CrewAI would not run inside Claude Code subagents.
- What is worth borrowing (ideas, not code): per-task checkpoint triggers (`on_events`, prune with `max_checkpoints`), guardrail-with-retry as a verifier contract, an event log schema. All implementable in ~hundreds of lines of CJS.
- If a user wants CrewAI, the right surface is rcode state exposure (read-only MCP or JSON CLI) that a CrewAI agent can call as a tool - Integrate at the edges only. Verdict overall: Avoid adopting; Build the three small borrowed ideas.
- Do not clone: rcode must not grow a Crew/Flow runtime. The moat is project memory + phase discipline across hosts.

## 5. Ecosystem threats and positioning implications

- Claude Code now natively ships skills, subagents, hooks, plugins/marketplaces, dynamic workflows, cross-session messaging and experimental agent teams (https://code.claude.com/docs/en/features-overview, 2026-11-27). The generic "persona + workflow files" layer is increasingly commoditised; rcode's differentiators that Claude Code does not document as built-in: phase/sprint state machine with a deterministic CLI, ADR/decision archive, drift/verification gates, multi-host install, Diwan dashboard. Unable to verify whether Claude Code's auto-memory overlaps the Memory Bank claim in depth (only CLAUDE.md memory seen in the features page).
- Agent teams are experimental, interactive-only and non-resumable (https://code.claude.com/docs/en/agent-teams): do not rebuild `/rcode-council` on them yet; keep subagent-based council and treat teams as an optional runner.
- Codex's subagent support changes rcode's "Codex has no agents surface" assumption (cli/install.js:529 vs Codex docs); schedule a verification (Improve C17).
- MAF 1.0 and LangGraph target enterprise app builders (Python/.NET), not IDE-resident coding workflows: low direct overlap, useful only as vocabulary for checkpoint/HITL design.
- Herdr/OpenHands cover runtime supervision/isolation - rcode should integrate/delegate, not compete (C5, C11, C16).

## 6. Recommended roadmap deltas (investigation output only)
1. Integrate: herdr runner in `RUNNERS` registry (C5/C16); respect AGPL boundary.
2. Build small: JSONL event log (C9); per-task checkpoints in state (C1); deterministic validators + Claude Code hook wiring (C10); minimal behavioural eval fixtures (C12).
3. Improve: Codex TOML agent emit and verify Codex subagent assumption (C17); evaluate Claude Code plugin packaging (C14).
4. Retain: markdown memory, file handoffs, LLM-interpreted workflows, host HITL.
5. Avoid: Python/CrewAI embedding, bespoke MCP/tool layer, own sandbox, agent message bus.

## Unknowns
- CrewAI current release number and exact guardrail docs beyond the Tasks page; AutoGen maintenance state; OpenAI Agents SDK release dates and tracing defaults (secondary sources only).
- Claude Code Agent SDK/headless capabilities (only linked, not read) - relevant to whether rcode can run workflows headlessly for evals.
- Codex subagent maturity (GA vs experimental) and the Codex version behind rcode's install assumptions.
- OpenHands microagents; Herdr's licence on the canonical repo vs forks (README says AGPL-3.0 on one source; verify before any integration).
- Whether rcode has any resume-from-checkpoint logic beyond what rcode/bin/lib filenames suggest (owned by other workstreams).
- Claude Code auto-memory feature overlap with Memory Bank.
