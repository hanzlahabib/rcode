# 18 — Plugin and SDK architecture (RT-21..RT-26)

Audit date 2026-11-27. Read-only.

## 1. Existing extension mechanisms

### RT-21 Module manifests (rcode/modules/*.yaml) are the only install-time extension unit
- Classification: Partially implemented
- Path(s): rcode/modules/{core,dev-practices,discovery,execution,seo}.yaml; cli/lib/install-plan.cjs:165-211 (`readModuleManifest`, `listAvailableModules`); cli/install.js:176,230,562-575 (`--module <name>`, unknown modules rejected); rcode/bin/rcode-tools.cjs:2806-2817 (`module list` hard-coded to core/execution/discovery)
- Evidence: manifest keys honoured by the parser: `name, requires, agents, workflows, commands, references` only (install-plan.cjs:175-196); `description`, `version` and anything else are ignored. The parser is a hand-rolled line scanner, not a YAML library (comments stripped by regex `#.*$`, so a `#` in a value is truncated). seo.yaml has `agents: []` and lists commands that are skill names, plus a `references:` comment noting claude-seo agents are "NOT bundled".
- Test evidence: install-matrix.test.cjs exists (module coverage not audited). Unable to verify dedicated manifest-parser tests.
- Maturity / limitations: modules are source-tree-internal: `SOURCE_ROOT/modules` is the only search path (install-plan.cjs:169), so a third party cannot add a module without editing the package. No module versioning semantics (`version: "1.0"` is decorative), no dependency resolution beyond a flat `requires`, no compatibility range with the rcode core version, no uninstall contract per module.
- Architectural consequence: modules are packaging buckets, not plugins. Making them extensible would first require a configurable module search path and a real parser.
- Confidence: high

### RT-22 Customization overlay is a sound, narrow extension point
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/lib/customize.cjs:1-40+ (design comment); rcode/bin/rcode-tools.cjs:3869 (wired); test/memlog-customize.test.cjs
- Evidence: overrides live in `.rcode/custom/<name>.md` (team, committed) and `<name>.user.md` (personal, gitignored), APPENDED after shipped content; installer never writes that dir. Rationale: replace-style overrides silently drop upstream changes.
- Test evidence: test/memlog-customize.test.cjs (shares a file with memlog).
- Maturity / limitations: text-only and per-workflow/skill name; cannot add commands, agents, hooks, adapters, or change schemas. Append semantics rely on the LLM honouring "ignore rule X above". Which names are customizable and who composes at read time is by workflow convention (not audited beyond the call site at rcode-tools.cjs:3869).
- Architectural consequence: this is the model for safe user-owned extension (installer-never-writes + append-only); reuse the directory for integration descriptors and adapter config.
- Confidence: medium-high

### RT-23 Frontmatter/state schemas exist as an internal contract, enforced by doctor
- Classification: Implemented but insufficiently tested
- Path(s): cli/lib/schemas.cjs (zod: SKILL.md frontmatter, agent frontmatter, `.rcode/state.json`); cli/doctor.js:26,58,493; rcode/config/model-profiles.schema.json; cli/lib/install-scaffold.cjs:155; rcode/bin/rcode-tools.cjs:3790-3793 (state schema_version 1|2)
- Evidence: skill/agent artifacts are validated with `{ok, errors[]}`; state has migrate (v1->v2). Compliance tests: test/compliance.test.cjs, test/skills-compliance.test.cjs, test/artifact-schema.test.cjs.
- Test evidence: those three files.
- Maturity / limitations: schemas describe rcode's own artifacts, not an external plugin API. No schema for module manifests, config.yaml, internal-workflows.yaml, command-aliases.yaml (the last two are checked by parity tests instead: test/internal-workflow-parity.test.cjs, test/command-alias-parity.test.cjs per their header comments).
- Architectural consequence: the pieces for a manifest contract (zod + doctor + parity tests) already exist; a plugin manifest could reuse them.
- Confidence: medium-high

### RT-24 Declarative registries: config.yaml, internal-workflows.yaml, command-aliases.yaml, team.yaml
- Classification: Partially implemented
- Path(s): rcode/config.yaml (module metadata, `state_directory: .rcode`, context thresholds, dashboard `server.port 7717 mode view-only`); rcode/internal-workflows.yaml:1-30 (declares command-less workflows; enforced by test/internal-workflow-parity.test.cjs); rcode/command-aliases.yaml:1-12 (enforced by test/command-alias-parity.test.cjs); rcode/team.yaml (rcode/agents has 47 entries (files + rules dir) vs roster yaml `agents:` list, not reconciled here; roster has id, file_path, skill_path, authority_level, domain_keywords)
- Evidence: parity tests make these registries drift-detecting, which is the strongest "contract" property in the repo. config.yaml mixes product metadata (`cultural`, greetings, Arabic name) with runtime settings.
- Test evidence: parity tests above; roster drift guarded by test/agent-team-parity.test.cjs; IDE list drift guarded by test/ide-list-parity.test.cjs (names only, contents not audited).
- Maturity / limitations: registries are internal sync tools, not public API; `.rcode/team.yaml` is the user-personalization point (config.yaml note: "Replace with real team members in your .rcode/team.yaml").
- Architectural consequence: team roster / agents are the only user-extensible "agent" surface; adding a custom agent requires dropping a file in the installed agents dir that the next install may sweep (install-manifest.cjs sweeps stale files except a never-sweep regex covering config/state/.planning/brain sources, install-manifest.cjs:230) — custom agent/skill files are NOT in that protected list. See RT-26.
- Confidence: medium

### RT-25 No SDK, plugin manifest, or stable programmatic API
- Classification: Not implemented
- Path(s): package.json:3-6 (`version 4.17.0`, `main: cli/index.js`, `bin`); cli/index.js:1-30 (exports a COMMANDS dispatch table, no `module.exports` found by grep); no `.claude-plugin/` or `plugin.json`; no TypeScript types; rcode/bin/lib/*.cjs are required by relative path only.
- Evidence: `grep module.exports cli/index.js` -> no match; installer logic is `require`d between cli/ files, with a refactor note "Split out of cli/install.js (#1066 Phase 1) — mechanical move, no behavior change".
- Test evidence: none found
- Maturity / limitations: all lib modules are internal; consumers depend on file layout (`.rcode/bin/rcode-tools.cjs`), CLI argv, and JSON output shape — an accidental, unversioned public API. Claude Code, Codex (`codex plugin` exists per help) and Gemini (`extensions`/`skills` subcommands per help) each have native plugin/extension systems; rcode packages for none (it copies files).
- Architectural consequence: the de-facto contract surface is (1) `rcode-tools` CLI JSON, (2) `.rcode/` + `.planning/` file formats, (3) SKILL.md/agent frontmatter, (4) hook entrypoints `rcode-hooks.cjs <subcommand>`. Candidates below stabilise those, not a new SDK.
- Confidence: high

### RT-26 Coupling that blocks third-party extension
- Classification: Partially implemented
- Path(s): cli/lib/install-ide.cjs:25 (SUPPORTED_IDES hard-coded list; header notes adding an IDE needs "three sites"); cli/install.js:534-541 (Gemini dropped); rcode/modules/seo.yaml (external plugin agents referenced, not bundled); rcode/workflows/execute-waves.md:116-132 (Claude `Task()` spawning); rcode/skills/actions/4-implementation/rcode-herdr-orchestration/** (project-specific `../sm-worktrees` and TSC-baseline gates); rcode/config/model-profiles.json (Claude aliases)
- Evidence: provider, spawner, model tiers, and a specific project's gates are baked into shared files.
- Test evidence: install-matrix.test.cjs covers install outputs; no test for third-party additions.
- Maturity / limitations: adding a provider = edit core installer + docs.
- Architectural consequence: extension seams that matter most: (a) provider/IDE descriptors, (b) runtime adapters (doc 09), (c) tracker adapters (doc 10), (d) tool-role mapping (doc 14).
- Confidence: medium-high

## 2. Stable-contract candidates (only where justified)

Justification test: used by >1 consumer today, already drift-checked or easy to, and costly to break.

1. `rcode-tools` JSON output + error envelope (consumers: every workflow, would-be MCP server). Needs: per-command output schema, `{ok,data,error}` envelope, `schema_version`. Justified: it IS the API already (RT-19).
2. Task/result envelope for workers: `task.json` in, `result.json` out (doc 09 section 4). Justified: needed by every runtime adapter and by Project OS evidence upload; today only implicit SUMMARY.md.
3. Plugin/module manifest v1 (extend module yaml): `name, version, rcode_compat (semver range), requires, provides:{agents,skills,commands,workflows,adapters,integrations}, permissions:{network,exec,paths}, tests`. Justified only if third-party modules are actually wanted; until then, keep module yaml internal and fix the `module list` drift (RT-19/21). Reuse zod + doctor + a parity test.
4. Provider descriptor: `{id, config_dirs, instruction_file, skills_dir, hooks:{file,events}, headless:{flags}, permission_map, mcp_config}` replacing the switch in install-ide.cjs. Justified: 8 IDEs already, each added via three edit sites.
5. Integration descriptor (doc 14) for optional MCP/CLI services.
6. Hook subcommand ABI: `rcode-hooks.cjs <name>` stdin/stdout JSON contract (already de facto; add schema doc and test per event).

Not justified now: a published npm SDK/types package, a plugin marketplace, a hosted registry, runtime code-loading plugins (supply-chain and permission cost with no consumer today).

Plugin security if/when added: manifest declares permissions; install shows them; no auto-exec on install; third-party content lives under `.rcode/plugins/<id>/` that the sweep never touches; hooks from plugins run with the same fail-open + circuit breaker (rcode-hooks.cjs:1285-1312) plus a per-plugin disable switch; signatures optional later.

## 3. Unknowns
- How `.claude/agents` custom user files interact with the installer sweep (install-manifest.cjs not read in full).
- Whether `cli/team.js` reads `.rcode/team.yaml` overrides as claimed.
- Test coverage of readModuleManifest edge cases.
- Which skills/workflows other than rcode-tools.cjs:3869 consume `.rcode/custom/`.
