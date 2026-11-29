# 02 - Current architecture (workstream REPO)

Audited tree: `fix/first-run` @ `c017a1f7` (= 4.17.0 + 13 commits; not the released 4.19.1 - see REPO-01 in `01-repository-inventory.md`). Diagrams are in `architecture-diagrams.md` (component diagram D1, runtime layout D4).

## 1. What rcode actually is today

**Plain answer: rcode is a prompt-and-file framework, not a runtime.** It is (a) ~120k lines of Markdown instructions (46 agents, 117 commands, 131 workflows, 99 skills, 94 references) that a host LLM CLI (Claude Code primarily) reads and follows, plus (b) a thin set of small, short-lived Node programs that the LLM or the host calls: an installer, a JSON state CLI (`rcode-tools.cjs`), a hook runner (`rcode-hooks.cjs`), and an optional local dashboard/PTY launcher. There is no resident rcode process that schedules, supervises or verifies work. All control flow lives in LLM-interpreted workflow text; the executable code provides durable state, guardrails and file generation.

Evidence for each leg:
- Command = thin wrapper that `@`-includes a workflow: `rcode/commands/execute.md:11-18` (`@.rcode/workflows/execute.md`, "Spawn rcode-executor subagents per dependency wave").
- Workflow = bash snippets and `Task()` templates the LLM executes: `rcode/workflows/execute.md:43-44,65,334,476,485,699,854,920,926` (calls to `node .rcode/bin/rcode-tools.cjs ...`, `Task(...)`); subagent selection is itself an LLM step reading `classify-plan` JSON (`rcode/workflows/execute-waves.md:74-95`).
- Executable layer: `rcode/bin/rcode-tools.cjs` (4,275 lines) with 25 libs, `rcode/bin/rcode-hooks.cjs` (1,375), `cli/` (12.8k), `server/` (16.1k).
- Product identity statements disagree with the above: `package.json:4` says "the AI team that never forgets. Persistent memory, specialist agents, and slash commands for AI IDEs"; `cli/index.js:61` ("Context-aware AI team methodology"); `docs/adr/0002-pivot-to-skill-driven-state.md` records a deliberate pivot to skill-driven state; `docs/what-is-rcode-code.md`, `METHODOLOGY.md` not audited. The best summary of the code is: **a project-management methodology (phase -> sprint -> story, council, memory bank) delivered as Claude Code commands/agents, with a JSON/Markdown state store and advisory hooks.**
- Secondary products inside the repo: SEO suite (9 `seo/` skills + SEO OS in later tags), a multi-agent "council" (`rcode/skills/agents/majlis-council`, `rcode/bin/lib/council-panel.cjs`), a read-only project dashboard ("Diwan/Majlis"), a PTY-based agent launcher (`server/orchestrator.js`), a GitHub sync CLI (`cli/github-sync.js`, 852 lines), a "brain" best-practices puller (`rcode/bin/lib/brain.cjs`), Memory Bank files (`cli/lib/memory-bank.cjs`, `rcode/bin/lib/memory-*.cjs`).

### REPO-09 Control plane is LLM-interpreted markdown; executable code does not drive the lifecycle
- Classification: Documentation or prompt only (for orchestration/scheduling); Fully implemented (for state primitives)
- Path(s): `rcode/workflows/execute.md` (1,145 lines), `execute-waves.md:74-130`, `execute-sprint.md`, `rcode/bin/rcode-tools.cjs:3821-4250`
- Evidence: `rcode-tools.cjs main()` is a stateless dispatcher: one process per call, switch on `subcommand`, compute, `console.log(JSON.stringify(result, null, 2))` (`:4250`). Nothing in `cli/`, `rcode/bin/` or `server/` loops over phases/waves, spawns subagents, or decides "next step"; the only automated spawns are `rcode-hooks`' detached `brain pull` (`cli/install.js:1686`) and the dashboard's PTY launcher. Wave dispatch, parallelism ("dispatch each Task() one at a time with run_in_background", `execute-waves.md:116-124`), checkpoint pauses, and retry/escalation are prose.
- Test evidence: `test/workflows-state-gating.test.cjs`, `test/do-workflow-agent-parity.test.cjs`, `test/at-ref-parity.test.cjs`, `test/cli-subcommand-parity.test.cjs` (static parity checks: workflows reference real CLI subcommands/agents); no test runs an LLM end-to-end except `test/eval/` harness (not executed here).
- Maturity / limitations: Reliability equals LLM instruction-following. The static parity tests and `dogfood-check.sh` (gating #465 "workflows reference non-existent CLI subcommands", baseline of 15 known drifts per `.github/workflows/dogfood.yml:6-9`) exist precisely because workflows can name CLI commands that do not exist.
- Architectural consequence: Replacing the host LLM CLI (or its model) changes behavior; there is no deterministic engine to port. Anything that must be guaranteed (verification before completion, no push, state consistency) must be re-expressed as code in a hook or in `rcode-tools` to be enforceable (see REPO-12/13).
- Confidence: high

## 2. Component map

| Layer | Component | Files | Executable? | Lifetime |
|---|---|---|---|---|
| L0 Host runtime (external) | Claude Code (primary), Cursor, Codex, Gemini, Grok, Windsurf, VS Code, Antigravity | n/a | external | session |
| L1 Instructions | commands -> workflows -> agents -> skills -> references -> templates | `rcode/{commands,workflows,agents,skills,references,templates}` | no (prompts) | read per invocation |
| L2 Hooks | `rcode-hooks.cjs` (13 subcommands), `.claude/hooks/*.sh` (repo-only), `cli/rcode-slash-router.cjs` | `rcode/bin/rcode-hooks.cjs`, `cli/rcode-slash-router.cjs` | yes | one process per host event |
| L3 State CLI | `rcode-tools.cjs` + `lib/` (state-*, phase, roadmap, progress, council-panel, memlog, memory-*, brain, config, verify, code-references, customize, gitignore, summary) | `rcode/bin/**` | yes | one process per call |
| L4 State stores | `.rcode/state.json`, `.rcode/config.yaml`, `.rcode/HANDOFF.json`, `.rcode/memory/**`, `.rcode/telemetry/cost.jsonl`, `.planning/{ROADMAP,STATE,PROJECT,REQUIREMENTS,MEMLOG}.md`, `.planning/phases/**` (PLAN/SPRINT/SUMMARY/VERIFICATION), `~/.rcode/{decisions.jsonl,logs/token-usage.jsonl,orch-history.json,orch-token}` | files | survives process death |
| L5 Installer/CLI | `cli/index.js` + install/update/uninstall/doctor/nuke/etc. | `cli/**` | yes | user-run |
| L6 Dashboard | `server/dashboard.js` (:7717 GET only), `server/orchestrator.js` (:7718, PTY + WebSocket), `server/lib/scanner.js`, Preact client | `server/**` | yes | long-running |
| L7 Build/CI | esbuild bundle, GitHub Actions | `scripts/`, `.github/` | yes | CI |

## 3. State model

### REPO-10 State is a JSON file plus Markdown files with several partially-overlapping sources of truth
- Classification: Implemented but insufficiently tested
- Path(s): `rcode/bin/lib/state-io.cjs:43-243`, `rcode/bin/lib/state-lifecycle.cjs:440-530`, `rcode/bin/lib/state-decisions.cjs:99-150`, `.rcode/state.json` (keys observed: version, project, created, updated, current_phase, current_plan, model_profile, milestone, phases, executions, decisions, blockers, council_sessions, chains, workstreams, active_workstream, last_session, current_sprint, velocity_history, sprints, plans, milestones, schema_version)
- Evidence: `.rcode/state.json` (gitignored in consumer projects via the managed block; tracked in this repo) coexists with `.planning/STATE.md`, `.planning/ROADMAP.md` and per-phase files. `state sync --from-disk` re-derives phase status from ROADMAP + files on disk (`state-lifecycle.cjs:456-518`): a phase becomes `complete` when its `*-VERIFICATION.md` has `status: passed`; a `passed` report lacking `falsification: upheld` is *flagged* in `self_certified_phases` but not downgraded (`:469-479`); a ROADMAP "complete" claim is downgraded to `in_progress` if VERIFICATION says otherwise (`:497-520`). `migrateState()` runs on every read (`state-io.cjs:61-147`) and writes normalized statuses back to disk (`:149-180`). Phase status enum: `planned|executing|executed|complete|blocked` (`:43`).
- Test evidence: `test/state-digest.test.cjs`, `state-reader-resolve-active-phase.test.cjs`, `workflows-state-gating.test.cjs`, `artifact-schema.test.cjs`.
- Maturity / limitations: **The completion gate is on the read/sync path, not the write path.** `phase set-status <N> <status>` (`rcode/bin/lib/phase.cjs:445-480`) accepts any enum value (e.g. `planned -> complete`) with no transition check and no VERIFICATION.md check; `phase complete <N>` (`:287-345`) only warns about earlier phases still `executing`. The verification-before-complete rule exists as workflow prose (`execute.md:854,877,920`) plus the sync-time cross-check. A direct `rcode-tools phase complete` call by an LLM, or hook-less run, bypasses it until the next `state sync`.
- Architectural consequence: State can lie transiently; the system self-heals by reconciling against artifacts on disk (a good design instinct) but depends on someone running `state sync` (installed git pre-commit hook does this on `.planning/` commits, `cli/lib/install-hooks.cjs:462-500`; `rcode-tools progress` also reports "VERIFICATION.md on disk but not complete", `progress.cjs:199`).
- Confidence: high

### REPO-11 state.json is read-modify-write without a lock around the read; lock is weak and non-portable
- Classification: Partially implemented
- Path(s): `rcode/bin/lib/state-io.cjs:185-242` (`writeState`), `:227` (`execSync('sleep 0.05')`), `rcode/bin/lib/state-decisions.cjs:99-110,124-140,175` (read then write), `rcode/bin/lib/phase.cjs:445-480`
- Evidence: Every mutator does `const state = readState() ...; mutate; writeState(state)`. `writeState` takes a lock only for the write itself: it polls `fs.existsSync(lockPath)` up to 50 times with `execSync('sleep 0.05')`, then `fs.writeFileSync(lockPath, pid)` (non-exclusive; not `wx`), writes `state.json.tmp` and renames (atomic replace). Two concurrent subagents (parallel wave executors, `execute-waves.md:116-124`) can both read version N and both write: last-writer-wins drops the other's update (e.g. two `state record-execution` calls). The existence-check/`writeFileSync` pair is a TOCTOU window. `sleep` is not a Windows command.
- Test evidence: none found for concurrent writers (`grep -l "concurrent\|race" test/*` not run exhaustively; no state-lock test file name present in `ls test`).
- Maturity / limitations: Atomic file replace protects against torn files, not lost updates. Stale-lock detection by PID liveness is present (`:219-227`).
- Architectural consequence: Parallel execution (a headline feature) is not safe for state; the design assumes mostly sequential state writes, with Markdown/artifact reconciliation (REPO-10) as the safety net.
- Confidence: high (code read); impact under real concurrency medium (not reproduced).

## 4. Hook layer (guardrails)

Hooks are installed by `ensureRcodeSettingsHooks` from `rcode/templates/settings-hooks.json` into project `.claude/settings.json` (default ON for `--yes`/non-TTY/prompt default; never in `--global`: `cli/lib/install-hooks.cjs:73-78`). Template wiring (11 entries): PreToolUse Edit|Write -> `pre-edit`, `compact-nudge`; PreToolUse SlashCommand -> `pre-workflow`; PreToolUse Bash -> `bash-guard`; PostToolUse Bash -> `post-commit`; PreCompact -> `pre-compact`; Stop -> `stop-verify`, `cost-track`, `stop`; UserPromptSubmit -> `prompt-router`; SessionStart -> `session-start`. Each command is `sh -c 'H=".rcode/bin/rcode-hooks.cjs"; ...; [ -f "$H" ] && exec node "$H" <sub> || exit 0'` (worktree-safe lookup, fails open if the file is missing).

### REPO-12 Hook enforcement strength: one hard guard, the rest advisory
- Classification: Partially implemented
- Path(s): `rcode/bin/rcode-hooks.cjs:100-123` (`preEdit`), `:132-182` (`preWorkflow`), `:231-330` (`postCommit`), `:336-457` (`bashGuard`), `:638-745` (`stopVerify`), `:1154-1195` (`stopHandler`), `:1250-1300` (breaker)
- Evidence:
  - **bash-guard is the only blocking guard** (exit 2): blocks `git push` unless the command begins with `RCODE_PUSH_OK=1`, blocks force-push (`--force`, `-f`, `+refspec`), `--no-verify`, `git reset --hard`, `git clean -f*`, and `rm -rf` outside an allowlist (`RM_SAFE_TARGET`, `:322`). Header admits it is "best-effort, NOT a security boundary" (`:324-337`). It is regex over the command string; compound/obfuscated forms (aliases, `git -c alias.x=push`, scripts) are not covered.
  - `pre-edit` header says "verify file was Read before Edit/Write (exit 2 if not)" (`:5`) but the code only prints "Advisory - session-read tracking not yet implemented" and exits 0 (`:111-115`); it depends on a `reads_in_session` input field (`:105`) that this repo never produces (only occurrence). Comment/code drift; effectively a no-op or a warning on every edit depending on the host payload (host payload not verifiable here).
  - `pre-workflow` warns only (exit 0). `post-commit` warns on AI attribution / `--no-verify` / non-Conventional subject after the commit already happened (`:285-310`; PostToolUse cannot undo it). `stop`/`stop-verify` print to stderr.
  - Circuit breaker: advisory hooks self-disable after 3 consecutive crashes per session (state file in `os.tmpdir()` keyed by parent PID); `bash-guard`, `pre-tool-use`, `pre-edit`, `pre-workflow` are exempt (`:1256`). Fail-open throughout, by design, so a hook bug never blocks the host.
  - The maintainer's repo policy (no push without approval, no `--no-verify`, Conventional Commits, no AI attribution) is **shipped as default behavior into every consumer project's** `.claude/settings.json`: a user's own Claude session in an rcode-installed project will have `git push` blocked until prefixed with `RCODE_PUSH_OK=1`.
- Test evidence: `test/bash-guard-hook.test.cjs`, `compact-nudge-hook.test.cjs`, `cost-track-hook.test.cjs`, `stop-verify-hook.test.cjs`, `precompact-hook.test.cjs`, `prompt-router-install.test.cjs`, `hook-supersede.test.cjs`, `slash-hook-router.test.cjs`, `skills-memory-hooks.test.cjs`.
- Maturity / limitations: Whether Claude Code surfaces stderr of an exit-0 hook to the model is an external-runtime behavior (Unable to verify here); advisory warnings may be invisible to the model.
- Architectural consequence: "Guardrails" are mostly nudges. The product claim of enforced process quality rests on LLM compliance + one regex guard.
- Confidence: high (code); medium (host surfacing)

### REPO-13 prompt-router and session-start inject context; routing is keyword-table, first match wins
- Classification: Fully implemented and tested
- Path(s): `rcode/bin/rcode-hooks.cjs:929-1075` (`promptRouter`), `:1199-1246` (`sessionStart`), `rcode/data/intent-table.json`, `cli/rcode-slash-router.cjs:1-118`
- Evidence: `prompt-router` reads the UserPromptSubmit payload, skips prompts already starting `/rcode-`, matches `INTENT_TABLE` keywords (first-match-wins, word-boundary, path-token masking #1067), dedupes once-per-intent per session in `os.tmpdir()`, and emits `hookSpecificOutput.additionalContext` ("Use /rcode-X for this task..."): a nudge, config-gated by `prompt_nudge`. `session-start` reads `.rcode/state.json` and emits a one-line primer plus relevance-ranked Memory Bank chunks via `memory-select.cjs` (`:1199-1246`). For Codex/Antigravity (no file-based slash commands) `cli/rcode-slash-router.cjs` converts `/rcode-<name> args` into injected command text from `~/.rcode/slash-commands/` (`:34-55`).
- Test evidence: `test/classifier.test.cjs`, `slash-hook-router.test.cjs`, `prompt-router-install.test.cjs`, `skills-memory-hooks.test.cjs`.
- Maturity / limitations: keyword matching, not intent classification; missing data file degrades to a once-per-machine warning (#952, `:975-1000`).
- Architectural consequence: Skill discovery quality is a keyword table maintained in sync with `workflows/do.md` by hand.
- Confidence: high

## 5. Dashboard and orchestrator

### REPO-14 "View-only dashboard" is accompanied by a command-launching orchestrator with `--dangerously-skip-permissions`
- Classification: Implemented but insufficiently tested
- Path(s): `server/dashboard.js:100-170,221-290`, `server/orchestrator.js:95-140,351-385,857-925`, `server/lib/view-only.js:1-35`, `server/lib/html/shell.js:37-40`
- Evidence: `dashboard.js` accepts GET/HEAD only (405 otherwise, `:105-110`), binds `127.0.0.1` (`:221-228`), serves `/api/{state,files,file,agents,hierarchy,memory}`, `/health`, `/api/orch-token` (same-origin guarded, `:158-170`). It forks `orchestrator.js` which listens on `127.0.0.1` (`:902-917`), requires a bearer token (constant-time compare, `:351-380`), and exposes POST `/api/run|stop|clean-sessions|reject|task-status`. `/api/run` spawns an agent CLI in a PTY; for claude the argv includes `--dangerously-skip-permissions` (`:129-135`). The `view_only` gate (config `dashboard.view_only: true` or `VIEW_ONLY=1`) blocks `/api/run` server-side but is **off by default** (`view-only.js:6-10`). The token is persisted at `~/.rcode/orch-token` and is returned to any same-origin page via `/api/orch-token`. The runner list includes non-claude CLIs marked beta/untested (`:96-160`). The orchestrator also writes `board-overrides.json`, rejections and `~/.rcode/orch-history.json` (`:241-341`).
- Test evidence: `test/dashboard-boot.test.cjs`, `dashboard-e2e.test.cjs`.
- Maturity / limitations: Containment is loopback + token + Origin check; any local process running as the same user can read `~/.rcode/orch-token` and drive the orchestrator. The "no write endpoints" rule in `CLAUDE.md` ("View-only - NEVER add write endpoints, POST handlers") is true for `dashboard.js` but **violated by `orchestrator.js`**, which is part of `server/` and ships in the package.
- Architectural consequence: Two different trust models live in `server/`: a read-only scanner and a privileged agent launcher. They share a token file and a process tree.
- Confidence: high

## 6. Duplication, abandoned and unreachable parts (observed)
- Source/mirror duplication (REPO-02): `rcode/` vs `.rcode/` vs `.claude/` vs `.cursor/` vs `.gemini` layouts; same content, four-plus copies in repo, drifting.
- Persona duplication: `rcode/agents/*.md` (46) vs `rcode/skills/agents/*` (23): two registries (`team.yaml`, `SKILLS_INDEX.md`, `agent-manifest.csv`).
- Namespace residue: `rihal-*` (legacy) vs `rcode-*`; `.gitignore` still lists `.rihal/*` ignores; `cli/migrate-namespace.js`, `cli/lib/namespace-migrate.cjs`; project directory name is still `rihal-code` while package is `@hanzlaa/rcode`.
- Large monolith: `rcode-tools.cjs` 4,275 lines vs the repo rule "Maximum file size 1000 lines" (`CLAUDE.md`), `install.js` 1,896, `uninstall.js` 1,060, `rcode-hooks.cjs` 1,375: four code files over the cap (extraction work #204/#1066 is visible but incomplete).
- Dead/unused path acknowledged in code: `state complete-phase` is "the unused twin" of `phase complete` (`phase.cjs:308-311` comment).
- Unwired model/pricing: `stopHandler` hard-codes $3/$15 per Mtok (`rcode-hooks.cjs:1177-1180`), not tied to the configured model profile.
- Unreachable-from-bin: `package.json bin` -> `dist/rcode.js` only; `main: cli/index.js` cannot load without devDeps.

## 7. Cross-platform / multi-IDE reality
- Native, tested: Claude Code (commands, agents, skills, hooks).
- Mapped to the claude layout: vscode, codex (+AGENTS.md block), grok (`install-ide.cjs:120-290`).
- Conversion only: Cursor `.mdc` (`convertToCursorMdc`), Windsurf rules, Gemini (`.gemini/rcode/`, labeled "beta - limited" in the wizard).
- Hook-based workaround: Codex and Antigravity via UserPromptSubmit router; Antigravity labelled experimental and only effective with `--global` (`install.js:571-600`).
- Hooks, `Task()` subagents and `rcode-tools` loops are Claude Code semantics; other hosts get "read the workflow via `rcode workflow show <name>`" (`cli/workflow.js:1-50`) and must self-orchestrate.

## 8. Unknowns
- Exact semantics of host-side hook payloads (`usage`, `response`, `reads_in_session` fields) - external runtime.
- Whether `docs/` architecture statements (`METHODOLOGY.md`, `what-is-rcode-code.md`, `USP.md`) are consistent with the code beyond what is cited.
- Runtime behavior of `dist/rcode.js` vs raw `cli/` (not built).
- Whether 4.18-4.19 changes (profiles, SEO OS, token diet) alter any finding above; only the HEAD tree was read.
