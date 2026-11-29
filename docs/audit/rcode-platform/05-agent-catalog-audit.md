# 05 - Agent catalog audit (PREFIX RAES, findings RAES-20..RAES-29)

Full per-agent table: `agent-inventory.csv` (46 rows, columns per brief). All facts below were read from `rcode/agents/*.md`, `rcode/team.yaml`, `rcode/config/model-profiles.json`, `rcode/bin/rcode-tools.cjs`, `cli/agent.js`, and the agent tests.

## Count: what "83 files" really is

`find rcode/agents -type f` = **83** = **46 agent definitions** (`rcode/agents/rcode-*.md`) + **37 on-demand rule files** under `rcode/agents/rules/<agent>/*.md` (10 agent folders: codebase-mapper, debugger, executor, orchestrator, phase-researcher, planner, project-researcher, roadmapper, sprint-checker, verifier). Rule files are not agents.

Of the 46 definitions, `team.yaml` registers exactly 46 ids (`grep -c '^  - id:'` = 46), partitioned as:
- **16 domain personas** ("council" roster): sadiq, waleed, fatima, mariam, hussain-pm, yousef, haitham, zayd, layla, zahra, nasser, khalid, noor, ahmed, hanzla, omar.
- **1 orchestrator persona**: orchestrator (Raees).
- **29 tactical/workflow subagents**: advisor-researcher, assumptions-analyzer, code-fixer, code-reviewer, codebase-mapper, debugger, deviation-analyzer, docs-auditor, edge-case-hunter, executor, integration-checker, nyquist-auditor, phase-researcher, planner, profiler, project-researcher, remediation-planner, research-synthesizer, roadmapper, security-adversary, security-auditor, sprint-checker, ui-auditor, ux-designer, verifier, plus the four skill-backed auditors i18n-auditor, cross-platform-auditor, dep-auditor, observability-auditor.

**Distinct agents: 46. File-level aliases/duplicates: 0.** There are, however, 2 filename-vs-`name:` mismatches (RAES-22), ~10 functionally overlapping pairs/clusters (RAES-25), and agent *skills* that have no agent file (hussain-sm, majlis-council, dalil-scout under `rcode/skills/agents/`; 23 agent skills vs 16 personas).

## Findings

### RAES-20 Catalog is internally consistent at file level and well-tested for registration
- Classification: Fully implemented and tested
- Path(s): rcode/team.yaml (542 lines); test/agents-registry.test.cjs; test/agent-team-parity.test.cjs; test/agent-color-parity.test.cjs; test/agent-size-budget.test.cjs; test/agent-description-budget.test.cjs; test/agents-tool-conventions.test.cjs
- Evidence: ran `node --test test/agent-team-parity.test.cjs test/agents-registry.test.cjs test/command-alias-parity.test.cjs test/internal-workflow-parity.test.cjs` -> 11 pass, 0 fail. Tests assert every agent file is in team.yaml, every `file_path`/`skill_path` resolves, tool names are PascalCase (forbids Gemini snake_case, #440/#445), colour parity, size/description budgets.
- Test evidence: as listed.
- Maturity / limitations: tests prove *registration*, not behaviour. Behaviour eval exists (test/agent-behavior-eval.test.cjs, not audited here).
- Architectural consequence: a typed spec can ride on these existing parity tests.
- Confidence: high

### RAES-21 Frontmatter schema is only {name, description, tools, color}
- Classification: Partially implemented
- Path(s): all rcode/agents/rcode-*.md lines 1-8 (field tally over 46 files); test/agents-tool-conventions.test.cjs:30-50 (parser)
- Evidence: every file has exactly `name, description, tools, color`. **No** `model`, `version`, permission scope, memory/read-scope, input/output contract, or dependency fields. Behaviour is injected through `@`-includes after the frontmatter (e.g. `@.rcode/references/agent-shared-rules.md`, `@.rcode/skills/agents/<x>/SKILL.md`; 10 agents are 10-19 line wrappers over a skill: ahmed, layla, nasser, noor, fatima, hanzla and the i18n/dep/cross-platform/observability auditors). Contracts live as prose tags (`<role>`, `<input>`, `<files_to_read>`, "Response format") with no schema.
- Test evidence: tool-name and colour tests only.
- Maturity / limitations: description is double-purpose (UI description + trigger text + "Do NOT use for" routing text), budgeted by tests.
- Architectural consequence: input/output contracts are not machine-checkable today.
- Confidence: high

### RAES-22 Filename != runtime name for two agents; one workflow and the CLI use the wrong one
- Classification: Partially implemented (defect)
- Path(s): rcode/agents/rcode-code-fixer.md:2 (`name: rcode-fixer`); rcode/agents/rcode-code-reviewer.md:2 (`name: rcode-reviewer`); rcode/workflows/code-review-fix.md:216,332 (`subagent_type="rcode-code-fixer"`); code-review.md:391, execute.md:723, lens-audit.md (use `rcode-reviewer`); cli/agent.js:40-56; rcode/team.yaml:351-353 (`id: rcode-code-fixer`); rcode/config/model-profiles.json (keys `code-fixer`, `code-reviewer`)
- Evidence: `rcode-tools list-agents` returns both `fixer`,`reviewer` and `code-fixer`,`code-reviewer` (file-derived plus manifest-derived ids, `rcode-tools.cjs:292-307`). The harness resolves subagent types by frontmatter `name` (the parity test comment says so, agent-team-parity.test.cjs:111-116, and this session's registered agent list shows `rcode-fixer`/`rcode-reviewer`, no `rcode-code-fixer`). `code-review-fix.md` spawns `rcode-code-fixer` (twice) which will not resolve at runtime; `rcode agent code-fixer` runs `claude --agent rcode-code-fixer` (cli/agent.js:56) with the same problem. The parity test is lenient - it accepts either filename stem or frontmatter name (:112-135) - so it cannot catch this.
- Test evidence: test passes while the defect exists (verified by running it).
- Maturity / limitations: only executor has a documented "Agent type not found" fallback (execute-sprint.md:150).
- Architectural consequence: single canonical id per agent (id == filename == name == team.yaml id == profile key) enforced by a strict test.
- Confidence: high (code), medium (runtime resolution - inferred from the test comment and this session's agent registry)

### RAES-23 Selection is hybrid: LLM judgement guided by three small deterministic helpers
- Classification: Partially implemented
- Path(s): rcode/bin/lib/council-panel.cjs:1-60 and AGENT_IDS; rcode/bin/rcode-tools.cjs:2233-2262,3917-3926; rcode/bin/rcode-hooks.cjs:786-817,929-1000; rcode/data/intent-table.json; rcode/workflows/execute-sprint.md:19-32; rcode/command-aliases.yaml (16 lines)
- Evidence: (1) **council panel** - pure keyword scorer `select-panel`, "zero LLM calls", max panel 3-4, `AGENT_IDS` lists 14 ids (`ahmed-hassani`, no hanzla/omar; team.yaml uses `rcode-ahmed`); (2) **classify-plan** - substring globs: frontend if `.tsx/.jsx/.css` or path contains `client`/`ui`; backend if `api|server|db|service`; maps to haitham/yousef/hanzla/executor. Verified false positive: `scripts/build.cjs` -> frontend/haitham ("build" contains "ui"); (3) **owner: frontmatter** in SPRINT.md, allowlist `haitham hanzla omar waleed yousef` (execute-sprint.md:26); (4) **prompt-router hook** - first-match keyword table (18 intents) that only *nudges* toward a `/rcode-*` command, never routes; (5) **LLM**: Raees/`rcode-do` read context and decide ("Route from context, never from a keyword table alone", contract.md). `command-aliases.yaml` is *not* a router - it only declares which commands intentionally @-include a differently named workflow (`config->settings`, `review-fix->code-review-fix`).
- Test evidence: panel-scorer, council-panel-and-roadmap, prompt-router(-table-sync/-install), router-activation tests exist; classify-plan has subcommand-existence coverage only.
- Maturity / limitations: three independent roster definitions (AGENT_IDS in code, team.yaml, VALID_OWNERS in a prompt) - see RAES-29.
- Architectural consequence: any typed AgentSpec should carry `routing: {keywords, owner_eligible, path_globs}` and generate these tables instead of duplicating them.
- Confidence: high

### RAES-24 Model assumptions have two unreconciled sources, and the code-side one has a dead branch
- Classification: Partially implemented (defect)
- Path(s): rcode/config/model-profiles.json (profiles quality/balanced/budget/inherit, 35 keys each); rcode/bin/rcode-tools.cjs:2875-2925 (cmdResolveModel, QUALITY_AGENTS :2895-2903); cli/lib/model-profiles.cjs:31,97; rcode/workflows/execute-waves.md (`resolve-model executor`)
- Evidence: workflows call `rcode-tools resolve-model` which **ignores the JSON**: balanced -> always `claude-sonnet-4-6`, budget -> always haiku, quality -> `QUALITY_AGENTS[agentId]` whose keys are `rcode-sadiq`, `rcode-waleed`... but valid ids are un-prefixed (`sadiq`; "Valid agents" list printed by the CLI), so every quality lookup falls through to sonnet - the opus assignments are dead. The JSON (consumed by `cli/lib/model-profiles.cjs`, `rcode show-model`) says e.g. balanced sadiq=opus. JSON also lists 4 keys that are not agents (`architect, doc-writer, ui-designer, doc-verifier`) and omits 15 real agents (ahmed, cross-platform-auditor, dep-auditor, haitham, hanzla, i18n-auditor, khalid, layla, nasser, observability-auditor, omar, orchestrator, yousef, zahra, zayd). Agent frontmatter never declares a model. (Repo hard-codes `claude-opus-4-7`/`sonnet-4-6`/`haiku-4-5`; the owner's current policy of Sonnet-only is not represented anywhere in code - it is a user-level directive.)
- Test evidence: none found for resolve-model semantics.
- Maturity / limitations: `model_override` and `inherit` work; per-agent differentiation does not.
- Architectural consequence: put `model_tier` in the AgentSpec, resolve in one function consumed by both CLI and workflows.
- Confidence: high

### RAES-25 Overlap map
- Classification: Documentation or prompt only
- Path(s): rcode/agents/*.md descriptions; rcode/team.yaml; agent-inventory.csv column overlaps_with
- Evidence (clusters with distinct-but-overlapping mandates; "Do NOT use for" lines exist only on personas):
  - **Implementers**: executor, hanzla, omar, yousef, haitham, waleed (executor-mode) - "owner:" routing picks among them (RAES-27).
  - **Reviewers**: code-reviewer, security-auditor, security-adversary, edge-case-hunter, ui-auditor, docs-auditor, fatima.
  - **Verification chain**: sprint-checker (plan) -> verifier (phase) -> integration-checker (milestone) -> nyquist-auditor (tests) - distinct stages, but fatima overlaps all.
  - **UX/UI**: layla (persona), ux-designer (tactical), ui-auditor, zahra.
  - **Research**: phase-researcher, project-researcher, advisor-researcher, research-synthesizer.
  - **Planning**: planner, roadmapper, remediation-planner, hussain-pm; **deviation-analyzer vs remediation-planner**.
  - **Docs**: noor vs docs-auditor. **Orchestration**: orchestrator (Raees) vs hussain-pm (documented split, orchestrator.md:62-71), plus ahmed.
  - **Fix**: code-fixer vs debugger vs executor.
- Test evidence: none (no overlap/ownership test).
- Maturity / limitations: personas carry explicit negative routing in descriptions; tactical agents do not.
- Architectural consequence: add `owns:` and `never:` arrays to the spec; lint for two agents claiming the same `owns`.
- Confidence: medium (judgement from descriptions/bodies)

### RAES-26 Tool grants: no agent can spawn; installed copies drift from source
- Classification: Partially implemented
- Path(s): rcode/agents/*.md `tools:` lines; .claude/agents/ (45 files, gitignored install); ~/.claude/agents/rcode-*.md (48)
- Evidence: zero of 46 agents list `Task`/`Agent` (VALID_TOOLS in agents-tool-conventions.test.cjs:23-27 allows `Task`), so orchestration happens only in the parent session. 42 of 46 agents have `Bash` (the exceptions are layla, ux-designer, zahra, hussain-pm), so "read-only" roles (reviewers, auditors, advisory personas) can still mutate via shell; write protection is prompt-level (`no-unauthorized-git-ops.md`, "audit-only"). Drift in the repo's own dogfood install `.claude/agents/`: 9 agents differ in `tools:` from source (haitham, hanzla, hussain-pm, nyquist-auditor, omar, waleed, yousef lack Write/Edit; remediation-planner has an extra Edit; orchestrator is missing entirely). `~/.claude/agents` copies differ in body (token-diet rewrite replaces `@...` includes with `agent-core.md` and quotes descriptions).
- Test evidence: tests read `rcode/agents` source only, not installed output.
- Maturity / limitations: this session's own agent registry reflects the stale install (e.g. `rcode-hanzla` tools without Write/Edit), i.e. persona "executor mode" cannot write when run from that mirror.
- Architectural consequence: spec needs `permissions: {write: false|paths[], shell: readonly|full, spawn: false}` enforced by a hook, and an install-vs-source drift check.
- Confidence: high

### RAES-27 Five personas are dual-mode (advisor vs sprint executor) selected by prompt pairing
- Classification: Documentation or prompt only
- Path(s): rcode/references/persona-executor-mode.md:1-30; rcode/workflows/execute-sprint.md:16-32; rcode/agents/rcode-{haitham,hanzla,omar,waleed,yousef}.md
- Evidence: executor mode is "when BOTH: `subagent_type` matches your persona AND the prompt names a SPRINT.md path"; otherwise advisory. Same file, two behaviours.
- Test evidence: none specific.
- Maturity / limitations: the trigger is enforced by the model reading its own spawn context, not by the harness.
- Architectural consequence: a typed spec must model `modes: [advisory, executor]` with per-mode tools/permissions, otherwise a single `tools:` list over-grants advisory mode.
- Confidence: high

### RAES-28 A typed AgentSpec can be layered without breaking the current format - via a sidecar, not in-frontmatter
- Classification: Not implemented (feasibility assessment)
- Path(s): rcode/agents/*.md frontmatter; test/agents-tool-conventions.test.cjs:30-50 and agent-team-parity parsers (`^([a-zA-Z_-]+):\s*(.+)$` line parsers); rcode/team.yaml; cli/lib/install-ide.cjs (installs agents verbatim)
- Evidence: frontmatter is flat `key: value` consumed by (a) the Claude Code harness (name/description/tools/color), (b) ad-hoc regex parsers in tests and `rcode-tools` (`/^name:\s*(\S+)/m`, `/^tools:\s*(.+)$/m`), (c) the installer, which copies and token-diet-rewrites bodies. Nested YAML/arrays inside frontmatter would be skipped or mis-parsed by those regex readers and could be dropped or warned about by other runtimes (cursor/gemini/codex consume the same markdown). `team.yaml` already is a typed registry (id, name, file_path, skill_path, role, authority_level, domain_keywords, description) that parity tests already join to the files.
- Test evidence: parity tests would catch spec/file drift once extended.
- Maturity / limitations: spec-in-frontmatter = low-risk only for flat scalar additions (`model_tier: sonnet`, `spec_version: 1`); structured fields (modes, permissions, contracts) should live in `team.yaml` (or `rcode/agents/agent-spec.yaml`) and be validated by a schema test.
- Architectural consequence: recommended path - extend team.yaml entries with `spec_version, model_tier, modes[], permissions{}, inputs[], outputs[], owns[], never[], memory_scope[]`; generate nothing at install time initially, only validate; later optionally project flat fields into frontmatter.
- Confidence: medium (harness tolerance of unknown frontmatter keys not tested here)

### RAES-29 Four roster sources with no single owner
- Classification: Partially implemented
- Path(s): rcode/team.yaml (46 ids); rcode/bin/lib/council-panel.cjs AGENT_IDS (14, un-prefixed, `ahmed-hassani`); rcode/config/model-profiles.json (35 keys incl. 4 non-agents); `readAgentManifest()` (.rcode/agent-manifest.csv) + `~/.claude/agents` scan feeding `listInstalledAgents()` (rcode-tools.cjs:292-307); VALID_OWNERS string in execute-sprint.md:26; .rcode/agents (12 files, stale subset)
- Evidence: ids diverge in prefixing and spelling (rcode-ahmed vs ahmed-hassani; code-fixer vs fixer; architect/doc-writer/ui-designer in profiles but absent as agents).
- Test evidence: agents-registry / agent-team-parity cover team.yaml only.
- Maturity / limitations: each addition requires touching up to five places.
- Architectural consequence: team.yaml (or its successor spec) as the only source; others derived and parity-tested.
- Confidence: high

## Unknowns
- Whether the harness ignores unknown frontmatter keys on every target IDE (not tested).
- Real-world selection accuracy of prompt-router/classify-plan (no usage telemetry in repo).
- Behaviour of `test/agent-behavior-eval.test.cjs` (not read).
- The 12-file `.rcode/agents` set purpose (appears to be a stale install subset; not traced).
