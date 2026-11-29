# 06 - Skills and commands audit (PREFIX RAES, findings RAES-30..RAES-39)

Counts below come from `find`/`ls` on the source tree at HEAD c017a1f7 (excluding node_modules, .planning, temp).

## Inventory

| Artifact | Count | Source of truth |
|---|---|---|
| Skills (`SKILL.md`) | **99** = actions 38, agents 23, core 26, seo 9, dev-practices 3 (+ `_shared/` markdown, 0 skills) | `rcode/skills/**/SKILL.md` |
| Slash commands | **117** | `rcode/commands/*.md` |
| Workflows | **131** (15 command-less internal workflows declared in `internal-workflows.yaml`; 2 command->workflow aliases declared in `command-aliases.yaml`) | `rcode/workflows/*.md` |
| Agents | 46 | see 05 |
| Human-facing index | claims "All 91 skills" | `rcode/skills/SKILLS_INDEX.md:3` |

Command frontmatter (117/117 files): exactly `name, description, argument-hint, allowed-tools` (+ 1 file with `triggers`/`not-for`). Skill frontmatter: `name`+`description` 99/99; `triggers` 87; `user-invocable` 80; `internal` 37; `metadata` 10; `argument-hint` 7; `allowed-tools` 6; `not-for` 5; `license` 4; `version`/`homepage`/`compatibility`/`when_to_use` 3 each.

## Findings

### RAES-30 Discovery and registration are filesystem + installer conventions with parity tests
- Classification: Fully implemented and tested
- Path(s): cli/lib/install-skills.cjs:63-196; cli/generate-command-skills.cjs:1-45,128-197; rcode/command-aliases.yaml; rcode/internal-workflows.yaml; test/command-alias-parity.test.cjs; test/internal-workflow-parity.test.cjs; test/no-source-command-skill-dupes.test.cjs; test/skill-name-dir-parity.test.cjs; test/install-skills-dedup.test.cjs; test/install-matrix.test.cjs
- Evidence: skills install to `.claude/skills/rcode-<name>/` (user-facing) or `.rcode/skills/` (internal); `user-invocable: true` beats `internal: true` (install-skills.cjs:80-101, reason: 36 of 38 internal skills declared both). Command-backed sidebar stubs are generated at install time (`generated: true`, `generated-by: rcode-install-v<version>`), never committed. Aliases/internal workflows are declared in two small YAMLs enforced both directions (no stale entries). Ran the four parity tests: 11/11 pass.
- Test evidence: as listed; `test/skills-compliance.test.cjs` (name+description present, 200-line body cap, name==dir), `skill-description-budget`, `skill-snapshot` (structural fingerprints in test/snapshots/skill-fingerprints.json), `build-skills-catalog.test.cjs`.
- Maturity / limitations: there is no machine registry of skills (no `skills.yaml`); `scripts/build-skills-catalog.cjs` generates a catalog but `SKILLS_INDEX.md` is hand-maintained and stale (91 vs 99).
- Architectural consequence: a skill/agent/command manifest generated from frontmatter would remove the hand index.
- Confidence: high

### RAES-31 Naming/versioning: namespace migration residue, no per-artifact versions
- Classification: Partially implemented
- Path(s): rcode/skills/*/ frontmatter (3 of 99 have `version`); rcode/workflows/execute-sprint.md:150 (`rihal-executor` fallback); MIGRATIONS.md:104; test/snapshots/skill-fingerprints.json:98 (`raees-orchestrator`); cli/migrate-namespace.js, cli/lib/namespace-migrate.cjs
- Evidence: canonical prefix is `rcode-*` (hyphen). Legacy `rihal-*`/`rcode:*` references survive: the executor fallback chain tries `subagent_type="rihal-executor"`; skill-fingerprint snapshot still has an old `raees-orchestrator` path; the dogfood repo has an un-prefixed legacy command set in `.claude/commands/` (add-phase.md ... frontmatter `name: rcode-add-phase`, gitignored) that the harness lists alongside the `rcode-*` global commands, so each command appears twice in this session's list (`add-phase` and `rcode-add-phase`). Agents and commands carry no version field at all; only the package version exists (`readPackageVersion`, stamped into generated stubs).
- Test evidence: skill-name-dir-parity, namespace-migrate tests exist.
- Maturity / limitations: cannot tell which skill content version a user has except via `.rcode/_config/files-manifest.csv` SHA lines.
- Architectural consequence: add `spec_version` + `since` to skill/agent/command frontmatter, validated by the existing compliance test.
- Confidence: high

### RAES-32 Validation tooling is structural, not behavioural
- Classification: Implemented but insufficiently tested
- Path(s): test/skills-compliance.test.cjs; test/skill-snapshot.test.cjs:1-30; test/skill-description-budget.test.cjs; CLAUDE.md "Testing Rules" greps; test/agent-behavior-eval.test.cjs
- Evidence: checks = frontmatter present, name/dir parity, 200-line body cap, description budget, structural fingerprints (headings/sections) diffed against a stored snapshot; repo CLAUDE.md additionally mandates a 5-component compliance (trigger header, overview, workflow, `## Output Format`, `## Examples`) enforced by a shell grep loop, not a test. No test loads a skill and asserts what it triggers or composes; no link-checker for `@`-includes inside skills/commands except `rcode-tools verify-references`.
- Test evidence: listed.
- Maturity / limitations: snapshot catches accidental structure change, not semantic regressions or overlapping triggers.
- Architectural consequence: add a trigger-collision lint (two skills sharing trigger phrases) and an include-resolution test.
- Confidence: high

### RAES-33 Composition is by `@`-include and flat `Skill()` calls, with no declared dependency graph
- Classification: Documentation or prompt only
- Path(s): rcode/commands/*.md (`@.rcode/workflows/<x>.md`); rcode/workflows/autonomous.md:424,452,477 (`Skill(skill="rcode-discuss-phase"...)`); rcode/agents/*.md (`@.rcode/skills/agents/<x>/SKILL.md`); rcode/skills/agents/orchestrator/SKILL.md:57-59 (planned sub-skills)
- Evidence: command -> workflow by same-name @-include (aliases declared for 2 exceptions); workflow -> skill via `Skill()` text; persona agent -> skill via @-include. No `requires:`/`composes:` metadata; planned composition skills (`rcode-raees-sequence/-parallel/-handoff`) are marked "[planned - not yet implemented]". `/rcode-do` is documented as "never spawns a Task, only dispatches via the Skill tool" (workflows/do.md:12).
- Test evidence: do-workflow-agent-parity.test.cjs (do router vs agents), command-alias-parity.
- Maturity / limitations: composition correctness is verified only by LLM execution.
- Architectural consequence: composition graph should be derivable from frontmatter for linting and for a workflow engine (see 08).
- Confidence: high

### RAES-34 Redundant / overlapping entry points
- Classification: Documentation or prompt only
- Path(s): see list
- Evidence:
  - **rcode-orchestrator vs rcode-raees-orchestrator**: repo has one skill, `rcode/skills/agents/orchestrator/SKILL.md` (`name: rcode-orchestrator`). The harness lists a second, `rcode-raees-orchestrator`, from a stale install dir `~/.claude/skills/rcode-raees-orchestrator/` (dated Jun 13, same description text, not in repo source; only trace is MIGRATIONS.md:104/test snapshot path and `.rcode/_config/files-manifest.csv:722-723`). Both compete for the same trigger phrases ("who should do this", "dispatch this"). There is also the **agent** `rcode-orchestrator` (05) - three artifacts, one name.
  - **rcode-herdr-orchestration (repo, 170 lines) vs herdr-orchestration (user-level ~/.claude/skills, 251 lines)**: same topic, diverged text, overlapping triggers.
  - **Routers**: `rcode-do` (picker), `rcode-next`, `rcode-help`, Raees dispatch, `prompt-router` hook nudges, `rcode-chain`, `rcode-autonomous` - six ways to answer "what should I run".
  - **SEO**: `seo/seo-growth-orchestrator`, `rcode-seo-os`, user-level `seo-growth-orchestrator`, `rank-and-rent-local-seo` (repo skill plus user-level plus rcode- copy) all appear in the skill list with overlapping descriptions.
  - **Council**: `rcode-council` command vs `majlis-council` skill vs persona agents.
- Test evidence: none for trigger collision.
- Maturity / limitations: the skill description budget (test) keeps per-skill text short but does not deduplicate.
- Architectural consequence: single canonical name per capability + trigger-collision lint + uninstall of retired names during `update`.
- Confidence: high for repo-side facts; medium for user-level copies (outside repo).

### RAES-35 Portability matrix: what the installer actually emits per IDE
- Classification: Partially implemented
- Path(s): cli/lib/install-ide.cjs:19,114-231,273-283; cli/lib/install-router.cjs:60-164; cli/install.js:521-558,963; cli/lib/install-hooks.cjs:366-441
- Evidence (table):

| IDE | agents | commands | skills | hooks/router | Status per code |
|---|---|---|---|---|---|
| Claude Code | `.claude/agents` | `.claude/commands` | `.claude/skills/rcode-*` (+ `.rcode/skills` internal) | settings hooks, CLAUDE.md block | full; the reference implementation |
| VS Code | `.claude/agents` (shared) | `.claude/commands` | same | marker `.vscode/rcode` | rides Claude Code layout |
| Grok | `.claude/*` shared | `.claude/commands` | same | - | "verified live" per comment (install-ide.cjs:210-224) |
| Codex | none - "Codex has NO subagent concept"; shared dir written but never read | none (no file slash commands) | `~/.codex/skills/rcode-*` (only with `--global`) | `~/.codex/hooks.json` UserPromptSubmit -> `rcode-slash-router.cjs` injects command body; `AGENTS.md` block | works only with `--global` (install.js:528-530) |
| Cursor | `.cursor/rules/rcode/agents` | `.cursor/rules/rcode/commands` | `.claude/skills` only (no cursor skills target found) | `.cursor/rules/rcode-prefer-do.mdc` | `convertToCursorMdc` is an identity function (install-ide.cjs:273-283); files copied as-is |
| Windsurf | `.windsurf/rules/rcode/agents` | `.windsurf/rules/rcode/commands` | same caveat | `.windsurf/rules/rcode-prefer-do.mdc` | same pass-through |
| Gemini CLI | **not implemented**: install.js:534-545 prints "Gemini CLI install not yet implemented... planned" and removes gemini from the target list, though `SUPPORTED_IDES` and `getPathsForIde` still list `.gemini/rcode/*` | - | - | - | contradiction between install-ide.cjs:141-147 and install.js:534 |
| Antigravity | `.antigravity/rcode/agents` | `.antigravity/rcode/commands` | - | `~/.gemini/antigravity/settings.json` UserPrompt router (global only) | experimental; project-local install deliberately skipped as inert (install.js:540-551) |
| Copilot | not in SUPPORTED_IDES | - | - | workflow bridge `rcode workflow show <name>` (cli/workflow.js) | bridge only |

  The non-Claude fallback for lifecycle workflows is `rcode workflow list|show` (cli/workflow.js:1-99), which just prints workflow markdown for the foreign agent to follow.
- Test evidence: test/install-matrix.test.cjs, prompt-router-install.test.cjs, slash-hook-router.test.cjs, router-activation.test.cjs, uninstall tests.
- Maturity / limitations: only Claude-family layouts are first-class; Cursor/Windsurf are directory copies; the subagent concept does not exist outside Claude Code, so the 46 agents are Claude-only, while the 99 skills are the portable surface.
- Architectural consequence: treat SKILL.md (Agent-Skills style) as the portable unit and generate per-IDE projections (real .mdc, GEMINI.md, etc.) from one spec.
- Confidence: high

### RAES-36 Gemini support is advertised in code paths but disabled at install
- Classification: Not implemented
- Path(s): cli/install.js:534-545; cli/lib/install-ide.cjs:19,141-147; cli/lib/install-ide.cjs:104 (prompt label "beta - limited")
- Evidence: wizard still offers Gemini ("beta - limited") then install.js strips it with "not yet implemented... GEMINI.md aggregation planned".
- Test evidence: none found asserting the Gemini path.
- Maturity / limitations: user-visible dead option.
- Architectural consequence: remove from wizard or implement the projection.
- Confidence: high

### RAES-37 Cursor/Windsurf "conversion" is a no-op
- Classification: Partially implemented
- Path(s): cli/lib/install-ide.cjs:273-283; cli/install.js:1187 comment ".mdc conversion for Cursor-targeted entries"
- Evidence: function body `return sourceText;` with comment "For now, we pass through as-is". No frontmatter mapping (`description`, `globs`, `alwaysApply`).
- Test evidence: none for conversion semantics.
- Maturity / limitations: Cursor rules without `.mdc` rule frontmatter will not activate by description.
- Architectural consequence: see RAES-35.
- Confidence: high

### RAES-38 MCP / portable skill convention compatibility
- Classification: Partially implemented
- Path(s): rcode/skills/**/SKILL.md; cli/workflow.js; repo root (no `.claude-plugin/`, no MCP server manifest - `ls -a` + grep of cli/ for "mcp" returned nothing relevant)
- Evidence: SKILL.md files with `name` + `description` YAML frontmatter and sibling `references/`/`steps/`/`templates/` folders match the common Agent Skills layout (installed verbatim, install-router.cjs copies whole skill folders to `~/.codex/skills/`). Extra keys (`triggers`, `not-for`, `user-invocable`, `internal`) are rcode extensions; harnesses ignoring unknown keys will still load the skill but will not honour `internal`/`user-invocable` (rcode handles those itself at install). No rcode MCP server exposes commands/skills/state, and no plugin manifest packages the set for Claude Code's plugin system. Workflow bridge is CLI text, not a protocol.
- Test evidence: skills-compliance (name/description), install-skills-dedup.
- Maturity / limitations: trigger text embeds in `description`, subject to harness budgets (generate-command-skills.cjs:21-30 documents the #710 "491 descriptions dropped" incident).
- Architectural consequence: an MCP server wrapping `rcode-tools` (state read/write, phase-plan-index, classify-plan) would be the portable control plane for non-Claude agents; a plugin manifest would be the packaging path for Claude Code.
- Confidence: medium (harness behaviour on unknown keys not verified here)

### RAES-39 Token/size discipline is a first-class constraint and reshapes artifacts at install
- Classification: Implemented but insufficiently tested
- Path(s): test/skill-description-budget.test.cjs; test/agent-description-budget.test.cjs; test/agent-size-budget.test.cjs; cli/generate-command-skills.cjs:21-45; ~/.claude/agents/rcode-*.md (rewritten bodies)
- Evidence: sidebar stubs trimmed to a minimal curated list after #710; installed agent bodies differ from source (`@.rcode/references/agent-core.md` replaces multiple includes, descriptions shortened - e.g. orchestrator). The distributed artifact is therefore not byte-identical to what source tests validate.
- Test evidence: budgets tested on source only.
- Maturity / limitations: install-time transforms are not covered by a "source vs installed semantic parity" test.
- Architectural consequence: validate the *installed* projection in CI.
- Confidence: medium

## Unknowns
- Whether Cursor/Windsurf/Gemini actually discover rcode content from the emitted paths (no live verification in repo except grok/codex comments).
- Which of the user-level skills duplicating repo ones (herdr, seo-*) are intentional.
- Runtime handling of unknown SKILL.md frontmatter keys across harnesses.
- Contents of scripts/build-skills-catalog.cjs output vs SKILLS_INDEX.md beyond the count mismatch.
