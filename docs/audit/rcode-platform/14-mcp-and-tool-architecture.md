# 14 — MCP and tool architecture (RT-16..RT-20)

Audit date 2026-11-27. Read-only.

## 1. Current state

### RT-16 rcode neither configures nor ships any MCP server or client config
- Classification: Not implemented
- Path(s): `grep -n mcp` across cli/*.js and cli/lib/*.cjs returned no matches; installers write `.claude/settings.json` hooks only (cli/lib/install-hooks.cjs:94-180) and never an `mcpServers` block or `.mcp.json`. No `.claude-plugin/` dir; package.json `bin`/`main` = cli/index.js.
- Evidence: MCP appears only in markdown (RT-17) and ADR 0003 (RT-18).
- Test evidence: none found (no test names matching mcp)
- Maturity / limitations: users must configure MCP themselves; rcode cannot guarantee a tool exists.
- Architectural consequence: every MCP dependency in prompts must be conditional with a fallback (some are, some are not — RT-17).
- Confidence: high

### RT-17 Prompts reference MCP tools opportunistically; behaviour on absence is inconsistent
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/verify-work.md:107-133 (Playwright/Puppeteer MCP, "if not configured, behavior is unchanged"); rcode/workflows/execute-waves.md:246-251 (prefer jCodeMunch/context7 "if available, else Grep/Glob"); rcode/skills/actions/4-implementation/rcode-browser-verify/SKILL.md:21-25,68 (Chrome DevTools MCP REQUIRED: "halt with 'DevTools MCP not configured'"); rcode/agents/rules/phase-researcher/detailed-guide.md:44-83 and project-researcher/detailed-guide.md:7-46 (hard-coded names `mcp__context7__*`, `mcp__exa__web_search_exa`, `mcp__firecrawl__*`)
- Evidence: tool names are literal and vendor-specific; Claude Code's `mcp__<server>__<tool>` naming is assumed, which differs in other hosts (e.g. Codex/Gemini register MCP tools under their own naming — Unable to verify exact schemes).
- Test evidence: none found
- Maturity / limitations: no capability probe code; the LLM decides at runtime whether a name exists. browser-verify is the only hard dependency and fails closed (good).
- Architectural consequence: introduce logical tool roles (`docs.lookup`, `web.search`, `browser.inspect`, `code.index`) with a per-host mapping in config, instead of literal `mcp__` strings in agent rules.
- Confidence: high

### RT-18 MCP server for the brain is a draft ADR, and a repo doc claims a release that has not occurred
- Classification: Documentation or prompt only
- Path(s): docs/adr/0003-mcp-server-for-rcode-brain.md:1-142 (Status "Draft · Design stub, not yet approved", dated 2026-04-24, tracks issue #163); rcode/brain/README.md:38 ("Live MCP replacement lands in v3.0"); package.json version 4.17.0
- Evidence: ADR lists unresolved hosting/auth/latency questions (Q1-Q6); proposes resources `rcode://standards/...` and tools like `getReviewChecklistFor(projectType)`. Package is already v4.17.0, so "v3.0" text is stale.
- Test evidence: none found
- Maturity / limitations: the ADR is about a hosted, org-specific standards server, NOT an MCP surface over rcode's own engineering state.
- Architectural consequence: two different ideas share the label "rcode MCP": (A) hosted standards/brain server (ADR 0003) and (B) local rcode-state/tools server (proposed below). Keep them separate; (B) has no hosting/auth burden.
- Confidence: high

### RT-19 rcode-tools.cjs is already a JSON-speaking tool layer, usable as an MCP substrate
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/rcode-tools.cjs (4275 lines; command switch ~3850-4100 with ~50 `case` labels incl. `commit`, `config`, `resolve-model`, `module`, `context`, state ops; results emitted `console.log(JSON.stringify(result,null,2))` at :3850,:3996,:4263); rcode/bin/lib/*.cjs (state-*, phase, verify, roadmap, progress, summary, brain)
- Evidence: workflows call `node .rcode/bin/rcode-tools.cjs <cmd>` and parse JSON (e.g. execute.md:151-166 `config-get/config-set`).
- Test evidence: test/rcode-tools-subcommands.test.cjs (coverage per subcommand not audited here).
- Maturity / limitations: file exceeds the project's own 1000-line cap (CLAUDE.md "Maximum file size: 1000 lines") by 4x; no JSON schemas for command outputs; errors via `console.error` + exit codes, not a typed envelope. `cmdModule list` hard-codes three modules (rcode-tools.cjs:2806-2817) while rcode/modules/ has five yaml manifests (core, dev-practices, discovery, execution, seo) — drift.
- Architectural consequence: an MCP server is a thin wrapper over these functions if output schemas and an error envelope are first stabilised; wrapping the monolith as-is would freeze its accidental shapes.
- Confidence: high

### RT-20 Hooks are the other tool boundary: fail-open, Claude-schema-specific
- Classification: Implemented but insufficiently tested
- Path(s): rcode/templates/settings-hooks.json (PreToolUse Edit|Write -> pre-edit, compact-nudge; SlashCommand -> pre-workflow; Bash -> bash-guard; PostToolUse Bash -> post-commit; PreCompact; Stop; UserPromptSubmit; SessionStart); rcode/bin/rcode-hooks.cjs:1285-1352 (circuit breaker `breakerTripped`, handlers pre-edit, bash-guard, stop-verify, cost-track, drift, ...); cli/lib/install-hooks.cjs:94-180 (merge by matcher, idempotent)
- Evidence: every hook command ends `|| exit 0` (fail-open); template `_comment` states pre-edit is "currently advisory (logs warning, does not block)". Hook script locates itself via `git rev-parse --git-common-dir` so worktrees resolve the main checkout's `.rcode/bin`.
- Test evidence: test/bash-guard-hook.test.cjs, compact-nudge-hook.test.cjs, cost-track-hook.test.cjs, precompact-hook.test.cjs, stop-verify-hook.test.cjs, hook-supersede.test.cjs.
- Maturity / limitations: hooks are advisory, so they are not a security boundary; installed project-local only for Claude (install-hooks.cjs:75 skips global).
- Architectural consequence: security-relevant enforcement (no-push, protected paths) cannot rely on these hooks; it needs provider sandbox/permission settings or an MCP/tool gateway that actually denies.
- Confidence: high

## 2. Should rcode expose its own MCP server? (design)

Recommendation: yes, but only a local, stdio, read-mostly server (option B), later and optional. Justification: rcode's value for non-Claude hosts is its state and verification; today other hosts only get prompt files (doc 09 RT-06). An MCP server gives Codex/Gemini/Cursor a uniform, schema-typed access path that doesn't depend on bash snippets or Claude's Task tool. Trade-off: it adds a second interface to keep in sync with rcode-tools.cjs, so it must wrap the same library functions, not fork them.

Candidate operations (tiered):
- Tier 0 read-only: `state.get`, `roadmap.get`, `phase.list|get`, `plan.get`, `summary.get`, `verification.get`, `progress.status`, `decisions.list`, `config.get`, `model.resolve`, `doctor.run`.
- Tier 1 bounded writes (idempotent, file-scoped under `.rcode/` and `.planning/`): `state.update_phase`, `decision.add`, `todo.add`, `memory.append`, `note.add`.
- Tier 2 git/exec (default OFF): `commit` (explicit pathspecs only; refuse push/force/amend; mirror project CLAUDE.md "no push without approval"), `worktree.create`.
- Never exposed: push, PR create/merge, deploy, arbitrary shell, secret read, config of other tools.
- Resources: `rcode://state`, `rcode://phase/<n>/plan|summary|verification`, `rcode://roadmap` (read-only); prompts for slash commands optional.

Security implications:
- Prompt-injection surface: tool results include repo-authored markdown (SUMMARY, PLAN) that a poisoned PR could shape; treat all returned text as untrusted data; return structured fields where possible.
- Confused deputy: a write tool called by a low-trust agent edits state that a high-trust orchestrator later trusts. Mitigate with per-session scopes (read-only default), an append-only audit log (`memlog.cjs` exists as precedent), and explicit allowlists.
- Path traversal: restrict to `PROJECT_ROOT` realpath; reject symlinks leaving root (worktrees complicate root resolution — hooks already use `git-common-dir`).
- No network egress, no credentials held by the server; stdio transport only at first (no HTTP listener) — contrast with ADR 0003's hosted design which needs auth/CORS/rate limits.
- Idempotency keys on Tier 1/2 writes (supports resumable adapters in doc 09 and Project OS retries in doc 10).
- Versioning: tool schema carries `schema_version`; additive-only within a major.

Not recommended now: hosted brain server (ADR 0003) before the local one; exposing `rcode-herdr-orchestration` operations over MCP (process control is the adapter's job and is the highest-risk surface).

## 3. Optional integrations (GitHub, SerpUp, Ahrefs, Semrush, LeadLyze, OpenMail, DB, browser)

Findings from repo: GitHub = first-class via CLI/lib (cli/github-sync.js, cli/lib/github*.cjs, `gh` usage in skills); browser = Chrome DevTools/Playwright MCP, prompt-only (RT-17); SEO skills (rcode/modules/seo.yaml) name external plugin agents "NOT bundled" (`claude-seo-plugin-agents.md`, install via `npx @hanzlaa/claude-seo install`). SerpUp, Ahrefs, Semrush, LeadLyze, OpenMail, DB: no references found in cli/ or rcode/bin (not grepped in skills prose beyond the seo module; treat as Not found in code).

Proposed pattern (not implemented): an "integration descriptor" per optional service — `{id, kind:'mcp|cli|rest', roles:['seo.keywords'], detect: {mcp_tool_prefix|binary}, auth: 'host-managed', write: false}` — resolved by capability probe at runtime. Rules: (1) read-only by default; (2) credentials owned by the MCP host/user, never read or stored by rcode; (3) paid-API calls (Ahrefs/Semrush) behind a cost-confirm step and a call budget; (4) DB integrations read-only roles; (5) outbound-message tools (OpenMail, LeadLyze) require explicit human approval per send; (6) each integration lives in an optional module/overlay (doc 18), absent for OSS defaults.

## 4. Unknowns
- Exact tool-name mapping conventions in Codex/Gemini/Cursor hosts for MCP tools.
- Whether any skill prose (rcode/skills/**) instructs use of SerpUp/Ahrefs/Semrush/LeadLyze/OpenMail beyond what grep of cli/ and rcode/bin showed; a skills-wide grep was not run for those names.
- Coverage depth of test/rcode-tools-subcommands.test.cjs.
- Whether Claude Code or other hosts will honour per-session tool scoping needed for the Tier model.
