# 09 — Runtime strategy and Herdr integration readiness (RT-01..RT-12)

Scope: model/runtime-agnostic strategy, Herdr readiness, provider differences. Audit date 2026-11-27. Repo HEAD c017a1f7 (branch fix/first-run). Read-only; no pane/session was created, killed, or messaged. Only `--help`, `herdr status`, `herdr integration status`, `herdr --skill`, `herdr api schema` (prints metadata) were run.

Evidence classes used: (a) prompt/markdown instructing an LLM, (b) executable code enforcing, (c) external runtime behaviour, (d) manual, (e) survives process death.

## 1. Herdr environment facts (class c, verified locally + official docs)

- Installed: `/home/hanzla/.local/bin/herdr`, `herdr 0.9.5`, channel stable, protocol 22, server running (`herdr status`).
- Sources (fetched 2026-11-27): https://herdr.dev/llms.txt (index), and v0.9.5 docs at https://raw.githubusercontent.com/herdrdev/herdr/v0.9.5/docs/next/website/src/content/docs/{socket-api,agents,session-state,add-herdr-support,integrations}.mdx. Fetch tool returns model-summarised text, not raw bytes: treat precise method lists as "docs-reported", cross-checked below against local `--help` where possible.
- Capability matrix (claim -> verification):

| Capability | Claim | Verified by | Status |
|---|---|---|---|
| Session create/discover | named persistent sessions, `herdr session list/attach/stop/delete`, socket `~/.config/herdr/sessions/<name>/herdr.sock`, resolution order `--session` > `HERDR_SOCKET_PATH` > `HERDR_SESSION` > default | local `herdr session --help`; socket-api.mdx | Verified (help) / docs |
| Workspace/tab/pane mgmt | `workspace|tab|pane|worktree` groups; worktree-backed workspaces (`herdr worktree create/open/remove`) | local help | Verified (help) |
| Agent start | `herdr agent start <name> --kind {claude,codex,gemini,...24 kinds} --pane <id> -- <agent args>`; returns after agent detected ready | local `agent start --help`, `herdr --skill` | Verified (help); not executed |
| Messaging | `herdr agent prompt <target> <text> [--wait --until S --timeout MS]`; rejects `agent_blocked` before sending; `agent_prompt_stalled` if no working/blocked within 5000 ms; "does not track turns" | local `agent prompt --help` (quoted) | Verified (help) |
| State detection | states `idle working blocked done unknown`; from screen-manifest detection unless an integration reports; `blocked` only when known approval UI matched, unknown prompts read as `idle` (`default_known_agent_idle_fallback`); Gemini CLI and Cline "less tested" | agents.mdx (docs-reported); `agent explain --help` exists locally | Docs-reported; behaviour Unable to verify live |
| Hook-reported state | `pane report-agent --source --agent --state idle|working|blocked --seq N --agent-session-id -- <resume argv>`, `release-agent`; `source` must not start `herdr:` | local `pane report-agent --help`; add-herdr-support.mdx | Verified (help) |
| Events | socket `events.subscribe` (newline-delimited JSON over Unix socket), events incl. `pane.agent_status_changed`, `pane.agent_detected`, `pane.exited`, `pane.output_matched`, `worktree.*`; no replay; `events_lost` on slow consumer; `events.wait` one-shot | socket-api.mdx; local `herdr api schema` lists schemas `event, subscription_event, request, ...` (schema_version 1) | Docs-reported; schema existence verified |
| Waits | `agent wait --until`, `pane wait-output --match/--regex` | local help | Verified (help) |
| Recovery | snapshot restore of layout/cwd; agent resume via integration-reported session id (`claude --resume <id>`, `codex resume <id>`); processes, screen, conversation lost unless native resume; pane history off by default; handoff experimental | session-state.mdx | Docs-reported; Unable to verify live |
| Remote | `--machine <label>` API forwarding, `--remote <ssh>` | local help; herdr --skill | Verified (help) |

Note the listed API surface also includes a `plugin.*` family and `agent.view.*`; rcode uses none.

## 2. Findings

### RT-01 Herdr skill drives panes by keystroke injection and screen-scraped status
- Classification: Documentation or prompt only
- Path(s): rcode/skills/actions/4-implementation/rcode-herdr-orchestration/SKILL.md:44-49,85-93,105-109; rules/orchestrator-rhythm.md:104-106; rules/composition-with-herdr.md:60-62
- Evidence: golden rule 1 "Send it via `herdr pane send-text` + `send-keys Enter`"; launch `send-text "cld"` + Enter then "Sleep 7s"; status table `working/blocked/idle/done/unknown`; the skill itself admits `agent_status` "is inferred from the pane's visible text, not a real process signal" and requires a 25-minute stuck heuristic.
- Test evidence: none found (no test references herdr; only grep hits are comments in cli/uninstall.js:136 and cli/lib/install-router.cjs:52).
- Maturity / limitations: pure LLM-followed procedure; nothing in cli/ or rcode/bin/ enforces worktree-per-agent, no-push, or status handling. Timing is a fixed sleep rather than a readiness signal.
- Architectural consequence: orchestration correctness depends on an LLM re-reading prose each wave; no durable orchestration state in code.
- Confidence: high

### RT-02 Installed Herdr 0.9.5 offers a structured agent API that rcode does not use
- Classification: Not implemented (rcode adoption)
- Path(s): local `herdr agent --help`, `herdr agent prompt --help`, `herdr agent start --help`; vs SKILL.md:85-93 (CLI reference lists only workspace/tab/pane verbs)
- Evidence: `agent start/prompt --wait/wait/explain/list/get/read/send-keys` and `pane report-agent|wait-output|run` exist; `herdr --skill` itself instructs `agent start` then `agent prompt ... --wait --timeout`. rcode's skill still documents the pre-agent-API verbs and says "Do NOT use `herdr pane run` for `cld`" (SKILL.md:44-46). The upstream-skill copy at ~/.claude/skills/herdr-orchestration/SKILL.md (251 lines) also still uses `send-text` (lines 17,49,85).
- Test evidence: none found
- Maturity / limitations: `agent start --kind claude -- <args>` removes the alias/`sleep 7` fragility and gives a readiness handshake; `agent prompt` uses bracketed paste so multi-line prompts and the leading `/rcode-do` line are submitted atomically.
- Architectural consequence: a thin Herdr adapter can replace most of the keystroke choreography; the skill's golden rules mostly encode workarounds for the old surface. Needs version gating (`herdr status`, protocol 22) since methods may be absent on older servers (docs: "unsupported methods ... normal errors").
- Confidence: high (help text read); live behaviour Unable to verify

### RT-03 Completion detection today is text/state heuristics plus file spot-checks; no structured result contract
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute-waves.md:297-309; rules/orchestrator-rhythm.md:104-108; rcode/workflows/execute-waves.md:140,264
- Evidence: fallback "if SUMMARY.md exists AND commits are found: treat as done"; executor prompt requires "SUMMARY.md created in plan directory". Herdr path: pane status + `herdr pane read`.
- Test evidence: none found for the spot-check logic (prompt-level).
- Maturity / limitations: SUMMARY.md + commits is the only artifact-based signal, enforced by LLM bash snippets, not by code. No exit code, no JSON result, no schema. A worker that commits but crashes before SUMMARY is indistinguishable from "still working".
- Architectural consequence: completion CAN be detected without parsing terminal text (see section 4) but rcode would need a `result.json` contract written by the worker/hook. Today the contract is implicit.
- Confidence: high

### RT-04 `cld` launch path: command construction and failure modes
- Classification: Documentation or prompt only
- Path(s): SKILL.md:44-63,105; references.md:58,130; rules/composition-with-herdr.md:19,62; /home/hanzla/.bashrc:149 (`alias cld='claude --dangerously-skip-permissions'`); templates/wave-prompt.md:1-3
- Evidence / failure modes (each derived from a file read):
  1. `cld` is a shell alias in ~/.bashrc:149, defined only for interactive bash; non-interactive shells and non-bash shells do not see it. SKILL.md avoids `pane run` for this reason, forcing `send-text`.
  2. Model flag differs by file: skill uses `cld --model sonnet` (references.md:58, composition-with-herdr.md:62); the owner policy in ~/.claude/CLAUDE.md requires `--model claude-sonnet-5-5`; auto-memory (MEMORY.md "LiteLLM model aliases") records that the bare `sonnet` alias 403s on this box's proxy. The skill hardcodes a Claude alias that conflicts with local policy; not verified live.
  3. `skip-permissions` means no human gate (SKILL.md:68-76); containment is the git worktree only. A worktree does not contain network, other directories, or `~/` writes.
  4. Fixed `sleep 7` after launch (SKILL.md:105; references.md:130 "~5-7s to boot"): races on slow starts; first prompt can land in the shell instead of the agent.
  5. Prompt delivery via `send-text` + `Enter`: multi-line text relies on terminal paste behaviour; `herdr agent prompt` documents bracketed-paste handling the skill does not use. Wave-prompt first line must be literal `/rcode-do ...` (rule 7); if the slash command is not installed in that worktree/home the line is just text.
  6. Stray buffer text rule (SKILL.md:50-51) shows the text-injection model already produced mis-submits.
  7. Skill requires worktree dirs `../sm-worktrees/...` (composition-with-herdr.md) i.e. project-specific (SM = schedule-manager) naming leaked into a generic skill. TODO/Not generalized.
- Test evidence: none found
- Maturity / limitations: works for the owner's machine; not portable to users without the alias, without herdr 0.9.x, or without bash.
- Architectural consequence: launch must become adapter-owned: explicit argv (`claude --permission-mode ... --model <resolved>`), explicit cwd, readiness handshake, provider-neutral prompt envelope.
- Confidence: high for 1,3,4,5,7; medium for 2 (policy/memory text, not live-tested)

### RT-05 Model selection is Claude-tier centric; "runtime compatibility" is prose
- Classification: Partially implemented
- Path(s): rcode/config/model-profiles.json (profiles quality/balanced/budget/inherit; `model_aliases` opus=claude-opus-4-6, sonnet=claude-sonnet-4-6, haiku=claude-haiku-4-5-20251001; `runtime_compatibility` text for codex/opencode/gemini_cli/openrouter/local); cli/lib/model-profiles.cjs:1-60; rcode/bin/rcode-tools.cjs:172-190,614-619,2864-2900; cli/show-model.js:49-53
- Evidence: resolution rules (steps 1-5) return null for `inherit`, alias-resolve tier names, else pass through. `runtime_compatibility.codex`: "Set profile to 'inherit' OR use model_overrides with OpenAI IDs". Aliases are pinned to 4.x ids that are stale relative to current models.
- Test evidence: none found by name for model-profiles (test/ has no model-profile test; `grep` of test names only).
- Maturity / limitations: the resolver is real code, but only Claude Code consumes `model:` per spawn (Task subagents). Other providers never get a per-agent model; guidance is advice. Three of four profiles hard-assume Opus/Sonnet/Haiku. No capability metadata (context window, tool use, structured output) exists.
- Architectural consequence: model selection should be capability-based (section 5) with tier names as one provider's aliasing, not the schema. Default profile `inherit` is the only provider-neutral one.
- Confidence: high

### RT-06 Per-provider install surfaces differ materially and are encoded as path switches (Gemini CLI install is not implemented)
- Classification: Partially implemented
- Path(s): cli/lib/install-ide.cjs:25 (SUPPORTED_IDES: claude,cursor,gemini,vscode,antigravity,windsurf,codex,grok), 127-230 (getPathsForIde: claude/vscode/codex/grok -> `.claude/agents|commands`; cursor -> `.cursor/rules/rcode/*`; gemini -> `.gemini/rcode/*` (dead: install.js:534-541 drops gemini, "planned — not yet implemented", although SUPPORTED_IDES lists it and install-ide.cjs prompts show "beta — limited"); antigravity -> `.antigravity/rcode/*`; windsurf -> `.windsurf/rules/rcode/*`); cli/lib/install-router.cjs:84-165 (Codex skills -> `~/.codex/skills/rcode-*/`, hook `~/.codex/hooks.json` event `UserPromptSubmit`; Antigravity `~/.gemini/antigravity/settings.json` event `UserPrompt`); cli/lib/install-hooks.cjs:94-180 (Claude `.claude/settings.json` hooks merged by matcher); rcode/templates/settings-hooks.json
- Evidence: see matrix below. Codex has "no subagent concept" (install-router.cjs comment), so rcode agents cannot surface there; Codex gets skills + AGENTS.md + `rcode workflow show` bridge (install-ide.cjs:188-196).
- Test evidence: test/install-matrix.test.cjs, test/slash-hook-router.test.cjs, test/prompt-router-install.test.cjs, test/install-skills-dedup.test.cjs exist (contents not audited here); no test exercises a provider's actual runtime.
- Maturity / limitations: guardrail hooks (pre-edit, bash-guard, stop-verify, cost-track) are installed only for Claude Code (`.claude/settings.json`, install-hooks.cjs:68-114, and not for `--global`: line 75). Other providers get only the slash-router hook (Codex/Antigravity). So safety enforcement is provider-uneven.
- Architectural consequence: "supports Codex/Gemini" means "files appear"; it does not mean workflows execute equivalently. The Task-tool-based wave executor (execute-waves.md:116-132, Task() calls) is Claude-specific; execute-waves.md:297 already admits "Copilot and runtimes where Task() may not return".
- Confidence: high on paths; medium on test sufficiency

Provider matrix (generated surfaces vs provider capability; provider columns verified by local `--help` of claude 2.1.332, codex, gemini):

| Concern | Claude Code | Codex CLI | Gemini CLI |
|---|---|---|---|
| rcode writes | `.claude/{agents,commands,skills}`, `.claude/settings.json` hooks, `.rcode/` | `.claude/*` (shared), `~/.codex/skills/rcode-*`, `~/.codex/hooks.json` UserPromptSubmit, AGENTS.md | NOTHING: install.js:534-541 prints "Gemini CLI install not yet implemented" and removes gemini from the IDE list (getPathsForIde still has a `.gemini/rcode/*` case, install-ide.cjs, but it is unreachable from install). No hooks, skills, or GEMINI.md generated |
| Config/instruction file | CLAUDE.md, settings.json | AGENTS.md, `~/.codex/config.toml` | GEMINI.md (not generated: Not found), `~/.gemini/` |
| Headless | `claude -p --output-format text|json|stream-json`, `--input-format stream-json`, `--json-schema`, `--max-budget-usd`, `--session-id`, `--no-session-persistence`, `--bg` | `codex exec --json`, `--output-schema FILE`, `-o/--output-last-message FILE`, `--ephemeral`, `-s/--sandbox` | `gemini -p`, `-o text|json|stream-json`, `--approval-mode default|auto_edit|yolo|plan`, `--session-id`, `--acp` |
| Resume | `--resume`, `--continue`, `--fork-session`, `--from-pr` | `codex resume/fork`, `codex exec resume [--last]` | `-r/--resume latest|N`, `--session-file`, `--list-sessions` |
| Permissions | `--permission-mode`, `--allowedTools`, `--dangerously-skip-permissions` | `--sandbox`, `--dangerously-bypass-approvals-and-sandbox` | `--yolo`, `--approval-mode`, `--policy` |
| MCP | `--mcp-config`, settings | `codex mcp` | `gemini mcp`, `--allowed-mcp-server-names` |
| Hooks | settings.json (PreToolUse, PostToolUse, Stop, ...) used by rcode | `hooks.json` (+ `[features] hooks=true` per Herdr docs) | `gemini hooks` subcommand exists (help); rcode does not use it |
| Usage reporting | Stop hook reads usage block -> cost.jsonl (rcode-hooks.cjs:739-745); `--max-budget-usd` | Unable to verify (`--json` event content not run) | Unable to verify |
| Herdr kind / integration | `claude` kind; integration installed but outdated v7<v11 here | `codex` kind; outdated v6<v10 here | `gemini` kind; no `integration install gemini` target (only antigravity-cli); docs mark Gemini "less tested" |

### RT-07 No RuntimeAdapter boundary exists in code
- Classification: Not implemented
- Path(s): grep "herdr" in cli/ and rcode/bin/ returns only cli/uninstall.js:136,790 and cli/lib/install-router.cjs:52 (hook-preservation comments); execution choreography lives in rcode/workflows/execute.md:143-212 and the skill markdown.
- Evidence: workflow reads `command -v herdr` inline (execute.md:157) and caches `workflow._herdr_available` via `rcode-tools config-set` (execute.md:162-166); do.md:454-477 reads the cache. No module owns worker lifecycle.
- Test evidence: none found
- Maturity / limitations: see RT-09.
- Architectural consequence: see section 3 (design) — the boundary must be introduced under rcode/bin/lib/ or a sibling package, and the skill reduced to policy.
- Confidence: high

### RT-08 Herdr integration freshness and hook coexistence
- Classification: Partially implemented
- Path(s): `herdr integration status` output (local); cli/lib/install-router.cjs:52-78 (merge preserves foreign hook entries, idempotent by command substring); cli/uninstall.js:136,790
- Evidence: this box reports `claude: outdated (v7 < v11)`, `codex: outdated (v6 < v10)`, `gemini`: no integration target. Docs: native session restore needs minimum integration versions (session-state.mdx); outdated integrations fall back to a plain shell after a Herdr restart. rcode's hook merging is explicitly designed not to clobber Herdr's hooks.
- Test evidence: test/slash-hook-router.test.cjs, test/uninstall-purge.test.cjs exist (not audited for herdr-entry preservation specifically) -> Unable to verify.
- Maturity / limitations: rcode neither checks nor repairs Herdr integration state; `rcode doctor` has no herdr check (grep: none in cli/doctor.js).
- Architectural consequence: the adapter's `discoverCapabilities` should surface `integration outdated -> resume unreliable` as a warning, not assume recovery.
- Confidence: high (status read); coexistence tests medium

### RT-09 Herdr availability check is a cached binary-presence probe
- Classification: Partially implemented
- Path(s): rcode/workflows/execute.md:143-212; rcode/workflows/do.md:454-477
- Evidence: `command -v herdr` -> `config-set workflow._herdr_available`; negative result cached with `_herdr_checked`, only re-probed when user names herdr; "Never auto-select D, even in yolo/--auto mode" (execute.md:203-206).
- Test evidence: none found
- Maturity / limitations: presence only — no version, protocol, server-running, or integration check. A stale `true` after uninstall yields a broken option; the opt-in-only guard is a prompt rule, not code.
- Architectural consequence: capability discovery needs structured output (`herdr status`, `herdr api schema --json`) not `command -v`.
- Confidence: high

### RT-10 All three providers expose non-interactive structured modes; rcode forbids them under Herdr
- Classification: Unable to verify (event payload shapes) / Not implemented (rcode use)
- Path(s): local `claude --help`, `codex exec --help`, `gemini --help` (flags in matrix above); SKILL.md:47-49 ("A non-interactive `claude -p` call is invisible to herdr")
- Evidence: help text only. Did not execute any prompt, so stream-json / `--json` event schemas, final-result fields, and exit-code semantics are unverified.
- Test evidence: none found
- Maturity / limitations: `-p` is "invisible to herdr" is true for pane state, but the trade is giving up the only provider-sanctioned structured result channel. Interactive-in-pane is required only if humans must watch/steer.
- Architectural consequence: adapter should support two worker modes: `headless` (preferred for unattended tasks: result JSON + exit code) and `interactive-pane` (Herdr, human-observable). Completion signalling order in section 4.
- Confidence: medium

### RT-11 Recovery and durability are split between Herdr (layout) and rcode files (intent)
- Classification: Documentation or prompt only (rcode side)
- Path(s): rules/orchestrator-rhythm.md:98 ("Resume from Phase 2"), templates/STATE-template.md, BACKLOG-template.md, templates/heartbeat.sh:1-29; session-state.mdx (external)
- Evidence: durable campaign state is `.planning/campaign/{BACKLOG,STATE,HEARTBEAT}`; heartbeat is a bash loop touching a file every 30s (heartbeat.sh) and its own header says the primary heartbeat is the assistant's ScheduleWakeup. SKILL.md:53 and orchestrator-rhythm warn `ScheduleWakeup` only fires under `/loop`.
- Test evidence: none found
- Maturity / limitations: survives process death (e): BACKLOG/STATE files, git branches/worktrees, Herdr `session.json` layout. Does NOT survive: the orchestrator LLM's context, running agent processes after Herdr server restart (unless native resume applies), in-flight prompts. `.planning/` is gitignored in many projects (references.md gotcha), so state may be uncommitted.
- Architectural consequence: recovery logic (reconcile worktrees <-> branches <-> panes <-> BACKLOG) should be code (`recoverSession`), not prose.
- Confidence: medium

### RT-12 Provider-ToS and safety posture
- Classification: Documentation or prompt only
- Path(s): SKILL.md:68-76; rcode/templates/settings-hooks.json (bash-guard, pre-edit advisory); rcode-hooks.cjs:739-745 (cost-track)
- Evidence: skill mandates skip-permissions for every worker; nothing in repo throttles fan-out count by provider quota (skill says wave size 3-5, prose). cost-track records usage, Claude Stop-hook only.
- Test evidence: test/cost-track-hook.test.cjs, test/bash-guard-hook.test.cjs exist.
- Maturity / limitations: no code that rotates accounts/keys or evades limits was found (grep for rotation not performed beyond skill text: treat as "none seen"). Design rule below keeps it that way.
- Architectural consequence: capability selection must treat quota/rate-limit as a stop signal, never as a trigger to switch identity or provider to continue the same task silently.
- Confidence: medium

## 3. Conceptual RuntimeAdapter boundary (design, illustrative, not a proposal to build all of it)

Responsibility split: rcode core owns task envelope (plan, acceptance, branch/worktree policy, verification). Adapter owns worker lifecycle. Provider CLI owns model execution. Herdr is ONE adapter (observability + persistence), not the model-agnostic layer.

```
RuntimeAdapter {
  discoverCapabilities(): Capabilities     // never throws; returns {available:false, reasons[]}
  createSession(spec): SessionRef          // spec: cwd/worktree, label, env allowlist; no model yet
  startTask(session, task): TaskRef        // task: prompt envelope, provider/model request, permission profile, result_path
  sendInput(task, text, {kind:'followup'|'answer'}): Ack
  getState(task): {state:'starting|working|blocked|done|failed|unknown', confidence:'structured|screen|none', since}
  subscribeEvents(filter): AsyncIterable<Event>  // push if provider/adapter supports, else poll-backed
  collectArtifacts(task): {result?:ResultJson, files[], commits[], usage?}
  cancelTask(task): void                   // cooperative first (Esc/ctrl+c equivalent), then kill
  terminateSession(session): void          // only sessions this adapter created
  recoverSession(ref): {recovered:bool, resumeSupported:bool, lostWork:string[]}
}
Capabilities { transport:'headless|pane|api', structuredResult:bool, eventPush:bool,
  interactiveInput:bool, resume:'native|reconstruct|none', permissionModes[], sandbox,
  maxParallel, usageReporting:'exact|estimate|none', models[], contextWindow? }
```

Candidate adapters: `headless-claude` (claude -p stream-json), `headless-codex` (codex exec --json), `headless-gemini` (gemini -p -o stream-json), `herdr` (agent start/prompt/wait + events.subscribe over socket, or CLI), `inline` (current Task() subagents, default). Herdr adapter reads provider state via `agent get` and, for completion, trusts the structured result file, using Herdr state only as a liveness hint.

Rules:
- Task result contract is a file the worker writes (`result.json` with schema_version, status, commits, summary_path, verification refs) in a path given by the adapter; adapter never infers success from terminal text.
- Idempotent resume: `startTask` carries a task_id; `recoverSession` reconciles by task_id from files, not from pane scrollback.
- Adapter must not choose a different provider/account to get around a quota or permission failure. A quota/429 maps to `failed:rate_limited` surfaced to the orchestrator/human. Fan-out concurrency comes from declared `maxParallel` per provider (a configuration the user owns).
- Permission profiles are neutral names (`read-only`, `workspace-write`, `bypass-isolated`) mapped per provider (`--permission-mode`, `--sandbox`, `--approval-mode`); `bypass-isolated` only inside a disposable worktree/container, mirroring SKILL.md:68-76.

## 4. Can completion be detected without parsing terminal text?

Ordered by trust (all claims = help-verified flags or docs-reported; none executed):
1. Exit code + final JSON from headless mode: `claude -p --output-format json` (single result) or `stream-json` (events, `--include-hook-events`), optional `--json-schema`; `codex exec --json` with `--output-schema`/`-o`; `gemini -p -o json|stream-json`. Strongest; requires headless worker. Payload shapes Unable to verify.
2. Worker-written `result.json` + commits on branch + SUMMARY.md (rcode already half-does this: execute-waves.md:297-309).
3. Hooks: Claude `Stop` hook already runs rcode code (`stop-verify`, `cost-track`, rcode-hooks.cjs:1331-1337); a Stop hook could write `result.json` / call `herdr pane report-agent --state idle --message ...` (Herdr API supports hook-reported state, add-herdr-support.mdx). Codex hooks.json exists; Gemini `hooks` subcommand exists (help) but unused by rcode.
4. Herdr structured events: `pane.agent_status_changed` via `events.subscribe` (docs-reported) — state is derived from screen manifests unless an integration reports it, so it is a hint, not proof (agents.mdx caveats: unknown prompts read idle; background work reads idle on Antigravity/Grok).
5. Terminal text (`pane read`, `wait-output`): last resort only.

## 5. Capability-based selection (design)

Inputs: task requirements (needs-write, needs-structured-result, expected duration, parallelism, human-observable, context size), user policy (allowed providers/models, quotas, permission ceilings — from config; user-owned), discovered Capabilities. Selection: filter by hard requirements, then by user preference order; unmet requirement -> degrade explicitly (e.g. no structured result => interactive-pane + human confirm) or stop and ask. Policy comes from `.rcode/config` (existing `model_overrides` mechanism, RT-05); rcode must not embed vendor names beyond adapters. No silent provider failover on quota.

## 6. Unknowns
- Live behaviour of `herdr agent start/prompt --wait/events.subscribe` (not executed; other sessions may be live).
- stream-json / `codex exec --json` / `gemini -o stream-json` event schemas and exit-code semantics.
- Whether Gemini CLI `hooks` can emit completion signals; whether Codex hooks fire on turn end.
- Whether `~/.claude/skills/herdr-orchestration` (251 lines) is installed from rcode or elsewhere; only partially read via grep.
- Whether `--model sonnet` 403s today (memory note only).
- Herdr doc statements were read through a summarising fetch; exact method lists should be re-checked against `herdr api schema --json` before building an adapter.
