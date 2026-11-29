# 13 — Quality gates and independent verification (audit section 18)

Repo: rihal-code @ fix/first-run, HEAD c017a1f7 (dirty tree untouched). Prefix SEC. Read-only investigation.
Legend for "who executes": **CODE** = executable JS/shell in `cli/`, `rcode/bin/**`, `server/`, `.github/` with a process exit code; **LLM-RUN** = a shell snippet or instruction inside markdown that the orchestrating/sub-agent LLM is told to run and then interprets; **PROSE** = instruction only, no command given.

## 1. Bottom line

1. rcode has **no code-executed quality-gate runner** for consumer projects. Every gate that touches the user's project (typecheck, lint, unit, build, e2e, a11y, perf, visual, SEO, security scan) is LLM-RUN or PROSE. No file records command, exit code, stdout hash or commit SHA as evidence. The only gates with captured exit codes are rcode's own CI (`.github/workflows/test.yml`, `release.yml`) and three small hook/CLI checks (syntax, commit format, schema-drift).
2. Phase completion is gated by **a grep over a markdown file written by an LLM** (`status: passed` + `falsification: upheld|human-accepted`, execute.md:835-848). The CLI that flips state (`rcode-tools phase complete`) has **no verification check** (phase.cjs:287-355). `state sync` does have a code cross-check (state-lifecycle.cjs:496-525) but it only downgrades on `status != passed`.
3. The design intent (independent verifier + adversarial falsifier + goal-backward must-haves + "SUMMARY is a claim not evidence") is stronger than most agent frameworks. The enforcement is entirely prompt-level. The commit c017a1f7 ("close 4 execute-path safety gaps") changed **five markdown workflow files and zero code files** (git show --stat), and no test covers any of the four fixes (grep of `test/` for `falsification|unfalsified|PRIOR_WAVE_FAILED|Branch consent` returns nothing).
4. Scenario "agent says done, production build and browser tests fail": **rcode will usually not detect it** (section 5).

## 2. Gate matrix

| Gate | Where specified | Executed by | Exit code captured/persisted? | Blocking? | Evidence |
|---|---|---|---|---|---|
| Per-task `<verify><automated>` (typically `npm test -- --filter=x`) | planner templates (agents/rules/planner/task-templates.md:12-15, 35-37, 188-190); execute.md `run_verify_commands` 635-675; execute-sprint.md:186 | LLM-RUN. The extraction is a python regex that prints raw lines such as `<automated>npm test</automated>` (tags are not stripped; the LLM must interpret them); `2>/dev/null` swallows extraction errors | No. Result is shown as PASS/FAIL text only; nothing written | Prose STOP unless `--skip-verify` or "user explicitly overrides" | execute.md:640-672 |
| Typecheck (`tsc`) | No gate. Mentioned in executor-playbook.md:66 as "passes `npm test`/`tsc`" and in checkpoint examples | LLM-RUN only if the planner writes it into a task `<verify>`; plan.md:534-536 and plan-spawn-planner.md:233-237 map raw `tsc --noEmit` to the project's real script name (`type-check`) at plan time | No | No default gate | no workflow step runs typecheck independently of `<verify>`; verifier spot-checks capped at 10 s |
| Lint | 7 markdown files mention eslint; 1 code file | PROSE | No | No | grep |
| Unit tests (current phase) | executor self-check (agents/rules/executor/self-check.md:34 "All tests passing (if tests were modified)") | LLM-RUN, self-attested | No; recorded as ticked boxes in SUMMARY.md | No code check | self-check.md:34, 201-216 |
| Regression (prior phases) | execute-regression-gates.md:31 `npx jest FILES --passWithNoTests --no-coverage -q 2>&1 \|\| npx vitest run FILES 2>&1` (also `cargo test`, `pytest`) | LLM-RUN | No. `\|\|` fallback means a failing jest run is followed by vitest; neither detects `node --test`/pnpm projects; empty file list passes | AskUserQuestion with 3 options (fix, continue, abort) | execute-regression-gates.md:19-57 |
| Integration / e2e | `rcode-qa-generate-e2e-tests` skill generates tests; `rcode-prove-it` is TDD guidance | PROSE (generation only; nothing runs them as a gate) | No | No | skills/actions/4-implementation/rcode-prove-it/SKILL.md (67 lines, no run step beyond "Run: <command>" template) |
| Build (`npm run build`) | Only as a task `<verify>` example (references/checkpoints.md:57, 618) | PROSE unless planner emits it; verifier spot-checks are capped at 10 s | No | No | behavioral-spot-checks.md:46, verifier-playbook.md:77 |
| Security scan (dep/secret/SAST) | `npm audit` named in 2 markdown files; semgrep/gitleaks/trufflehog: 0 hits anywhere | PROSE (`rcode-security-auditor`, `rcode-dep-auditor` agents are LLM reading code; "audit-only" agents still carry Bash in `tools:`) | No | No | grep; agents/*.md frontmatter |
| a11y (axe/pa11y) | 0 hits | Not implemented | n/a | n/a | grep |
| Perf (lighthouse/trace) | `rcode-perf`, `rcode-browser-verify` skills; lighthouse appears only as an intent keyword (rcode-tools.cjs:841) | PROSE; browser-verify halts if DevTools MCP absent | No | No | rcode-browser-verify/SKILL.md:20-24 |
| Visual regression | `rcode-browser-verify` "diff against stored baseline or verbal description" | PROSE; no baseline store or diff code | No | No | SKILL.md step 5 |
| SEO regression | SEO skills (`rcode-technical-seo-checker`, `rcode-seo-audit`) | PROSE / LLM judgement | No | No | skills/seo |
| Migration / schema drift | `verify schema-drift` (verify.cjs:78-117) + workflow schema_drift_gate | **CODE** (git log scan of phase commits for `schema.prisma`/`*.sql` without a new `prisma/migrations/` dir) but see SEC-06: contract mismatch | Yes inside the JSON; not persisted | Intended; effectively non-blocking | verify.cjs; execute-regression-gates.md:76-83 |
| Acceptance criteria (`<done>`) | SPRINT.md `<done>`; verifier must-haves from ROADMAP success criteria | PROSE: verifier maps truths to code by reading | VERIFICATION.md text | status gate (below) | verifier-playbook.md:44-80 |
| Syntax of changed files | `stop-verify` hook | **CODE** (`node --check`, `JSON.parse`, JSONC tolerant) | Yes, exit 1 + stderr; dedup file in tmpdir | Advisory (exit 1 is non-blocking in the harness) | rcode-hooks.cjs:638-744 |
| Commit format / attribution | `post-commit` hook; `rcode-tools commit` | **CODE** | Hook: warning only. `rcode-tools commit` throws | `commit` blocks; hook warns | rcode-hooks.cjs:231-318; rcode-tools.cjs:1164-1300 |
| rcode's own test suite | `.github/workflows/test.yml` (`node --test`), `release.yml` gate `pnpm test` | **CODE (CI)** | Yes, CI exit code | Yes for release tag | release.yml:42-47 |
| Code review | execute.md `code_review_gate` 677-; `rcode-reviewer` writes REVIEW.md with counts | LLM-RUN (agent); severity counts parsed by shell with fail-safe default "malformed = block" (execute.md:~720-730) | REVIEW.md frontmatter | Blocking on critical/high; a reviewer crash is explicitly non-blocking | execute.md:700-735 |

## 3. Findings

### SEC-01 No executed gate runner; no evidence ledger
- Classification: Not implemented
- Path(s): rcode/bin/rcode-tools.cjs (full subcommand list 3832-4110, no `gate`/`evidence`/`run` command); rcode/bin/lib/verify.cjs:1-123
- Evidence: `rcode-tools` exposes `verify schema-drift` only. grep for `exit_code|exitCode|evidence` in `rcode/bin/**` finds no gate-result writer. Per-task `<verify>` results are shown and discarded (execute.md:655-672).
- Test evidence: none found
- Maturity / limitations: pass/fail truth is whatever the LLM reports after running a command. A run cannot be replayed or audited after `/clear`.
- Architectural consequence: completion is a claim chain (executor claim -> verifier claim -> falsifier claim) with no machine-held ground truth. Any model regression or sycophancy flows straight into `phase complete`.
- Confidence: high

### SEC-02 `phase complete` / `phase set-status` have no verification gate
- Classification: Partially implemented (gate lives in workflow prose; code gate only in `state sync`)
- Path(s): rcode/bin/lib/phase.cjs:287-355; rcode/bin/lib/state-lifecycle.cjs:455-525; rcode/workflows/execute.md:827-905
- Evidence: `phase complete` sets `status = 'complete'` after only a stale-earlier-phase warning (phase.cjs:300-327). The `uat_gate` (execute.md:827-848) is a bash snippet in the workflow: `grep -qE "^status:[[:space:]]*passed"` then `grep -qE "^falsification:[[:space:]]*(upheld|human-accepted)"`. `state sync` downgrades a ROADMAP "complete" to `in_progress` if VERIFICATION.md status is not `passed` (state-lifecycle.cjs:496-525) and records `self_certified_phases` for passed-without-falsification but **does not downgrade them** (comment at 471-481 says deliberately, for history). `verPassed` alone maps to disk status `complete` (state-lifecycle.cjs:482-486).
- Test evidence: test/workflows-state-gating.test.cjs (7 tests) only asserts, by regex over markdown, that `VERIFICATION_STATUS|uat_gate` text precedes `phase complete` in execute.md (lines 27-43). No test of `unverified_complete_claims`/`self_certified_phases`.
- Maturity / limitations: an agent (or human) can call `node .rcode/bin/rcode-tools.cjs phase complete N` directly and succeed; an agent can also write `falsification: upheld` itself, since the stamp is plain text that the orchestrator LLM writes (execute-verify-phase-goal.md:108-110).
- Architectural consequence: "independent verification" is a convention enforced by the same LLM it constrains. Safe-by-construction would require the CLI to refuse `complete` without an evidence record produced by code.
- Confidence: high

### SEC-03 c017a1f7 fixes are prompt edits; untested; one comment overclaims
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute.md (+43 lines), execute-sprint.md (+25), execute-waves.md (+13), autonomous.md, resume-work.md (git show --stat c017a1f7: 5 files, 91 insertions, 12 deletions, all under rcode/workflows/)
- Evidence: (1) `PRIOR_WAVE_FAILED` is a bash variable the orchestrator LLM must remember to set (execute-waves.md:460). (2) unfalsified gate = two greps (execute.md:838-846). (3) protected-branch preflight is a bash block in execute-sprint.md:347-370 that the executor LLM reads, plus a forwarded text line `Branch consent: --on-main (user-granted at orchestrator launch)` (execute.md:80-85). (4) The commit message says "task_commit now refuses on main/master/develop/v2-prototype"; `cmdCommit` (rcode-tools.cjs:1164-1300) contains no branch check, and grep for `protected|branching_strategy` in rcode-tools.cjs returns only a config-spread line (116). `rcode-tools commit` on main succeeds.
- Test evidence: none found for any of the four fixes.
- Maturity / limitations: fixes close the prose gap the audit saw, but a sub-agent that ignores or never loads execute-sprint.md still commits on main. The `--on-main` consent is a free-text line any prompt can contain.
- Architectural consequence: the repo's own mitigation pattern is "write more prose + a grep-the-markdown test". To fix the class, move branch/consent/falsification checks into `rcode-tools commit` / `phase complete` and test them behaviourally.
- Confidence: high

### SEC-04 `verify artifacts` and `verify key-links` are referenced everywhere and do not exist
- Classification: Not implemented
- Path(s): rcode/bin/lib/verify.cjs:107-117 (dispatch handles `schema-drift` only; default throws `Unknown verify subcommand`); callers: rcode/workflows/verify-phase.md:118,163; execute-waves.md:488; agents/rules/verifier/artifact-verification.md:25; agents/rules/verifier/key-links.md:8; references/verifier-playbook.md:50,74
- Evidence: workflows call `verify artifacts "$plan" 2>/dev/null` and say "Fallback (if ... returns an error or is unimplemented)" (verify-phase.md:123,168). The `2>/dev/null` swallows the error, so the L1-L3 artifact and key-link checks always degrade to LLM grep.
- Test evidence: none found
- Maturity / limitations: the fallback is honest in the markdown, but the playbook and the verifier agent present these as available deterministic helpers.
- Architectural consequence: the most mechanical part of verification (exists / substantive / wired) is not mechanised. This is where code could replace the most LLM tokens and the most false positives.
- Confidence: high

### SEC-05 Regression gate cannot detect failures it is meant to catch
- Classification: Partially implemented
- Path(s): rcode/workflows/execute-regression-gates.md:19-57
- Evidence: the test-file list is extracted by an LLM from prior VERIFICATION.md text; runner detection is `package.json -> jest || vitest`. A project on `node --test`, mocha, playwright or `pnpm test` gets `npx jest` (downloads or errors) then `npx vitest`; `--passWithNoTests` turns an empty list into success. Exit status is not stored; result is a printed table.
- Test evidence: none found
- Maturity / limitations: only the last 5 prior VERIFICATION.md files are scanned (`tail -5`, line 22).
- Architectural consequence: cross-phase regressions in non-jest/vitest projects pass silently.
- Confidence: high

### SEC-06 Schema-drift gate: contract mismatch makes it effectively non-blocking
- Classification: Partially implemented
- Path(s): rcode/bin/lib/verify.cjs:78-117; rcode/workflows/execute-regression-gates.md:76-110
- Evidence: workflow runs `verify schema-drift "$PHASE"` **without `--block`** and expects keys `schema_files, orms, unpushed_orms, message`. verify.cjs returns `drift_detected, blocking (= Boolean(opts.block) && drift), drift_files, missing_migrations, commits_scanned` and only understands Prisma (`schema.prisma`, `*.sql`, `prisma/migrations/`). With no `--block`, `blocking` is always false; the workflow only BLOCKs on `drift_detected AND blocking` (line 83). The fail-safe `|| echo '{"blocking":true}'` fires only if the command itself errors. Drizzle, Supabase, Alembic, Rails, Django are not detected despite the workflow text listing ORMs.
- Test evidence: none found (grep `schema-drift|cmdSchemaDrift` in test/ is empty)
- Maturity / limitations: it also scans `git log` for commit subjects matching `\d+-\d+` (verify.cjs:34-41), so commits that do not carry the phase number are invisible.
- Architectural consequence: the "migration" gate is the one place where code does exist and it is mis-wired to its caller. Treat migration safety as not enforced.
- Confidence: high

### SEC-07 Verification independence is context-level only; the build/test of the whole product is outside the verifier's remit
- Classification: Documentation or prompt only
- Path(s): rcode/agents/rcode-verifier.md:1-40; rcode/references/verifier-playbook.md:44-80; rcode/workflows/execute-verify-phase-goal.md:57-110; rcode/agents/rules/verifier/behavioral-spot-checks.md:46-50
- Evidence: verifier and falsifier are the same `subagent_type="rcode-verifier"` with the same `{verifier_model}`; the falsifier is told not to read SUMMARY/VERIFICATION (lines 77-81) and to default to REFUTED when unsure (line 100). Positives: explicit "do not trust SUMMARY", reachability levels 5/5b, requirement "Consequences (testable)" (playbook 6e), assumption gaps (6d). Limits: behavioural spot-checks are "2-4 quick commands (<10s each)", "do not start servers" except the UI smoke check; no step runs the project's build, typecheck, full test suite or e2e. Verifier has `Write` and `Bash` tools, so it can edit code or the report it is auditing; "DO NOT commit" is prose.
- Test evidence: test/agent-behavior-eval.test.cjs and test/eval/ exist (prompt eval harness); none exercises verifier false-positive cases (not read in depth; see Unknowns).
- Maturity / limitations: strongest anti-self-certification design in the repo, but both agents are probabilistic readers of code, not runners of it.
- Architectural consequence: it catches stubs, orphaned modules and dead wiring (a class tests miss). It cannot catch "does not compile in production mode" or "browser flow broken".
- Confidence: high

### SEC-08 Executor can mark its own task complete
- Classification: Documentation or prompt only
- Path(s): rcode/agents/rules/executor/self-check.md:7-60, 201-216; rcode/references/executor-playbook.md; rcode/workflows/execute-sprint.md (task completion precedence table, referenced in test/workflow-behavioral.test.cjs header)
- Evidence: the Self-Check block is a checklist the executor ticks in SUMMARY.md ("If any checkbox is unchecked, status is FAILED"). Task completion is derived from the executor's own SUMMARY and commit. Independent checks that follow (run_verify_commands, code_review_gate, regression, verifier) all run after all executors finish, at phase level, by the orchestrator.
- Test evidence: test/workflow-behavioral.test.cjs (27 tests) greps markdown for gate wording.
- Maturity / limitations: per-task there is no independent verification; per-phase there is, subject to SEC-02.
- Architectural consequence: a task can be marked done with a red build and only be caught at phase end, after token cost for later waves has been spent.
- Confidence: high

### SEC-09 Hooks give advisory signals only; none blocks on quality
- Classification: Fully implemented (as advisory) / Documentation or prompt only (as a gate)
- Path(s): rcode/bin/rcode-hooks.cjs:100-125 (pre-edit always exits 0), 638-744 (stop-verify exit 1), 1154-1190 (`stop` hedging regexes `I'll implement this|I would add|you could add|TODO:`), rcode/templates/settings-hooks.json
- Evidence: `pre-edit` reads `reads_in_session` which the harness does not supply, so it prints an advisory and exits 0 (lines 105-113, "session-read tracking not yet implemented"). stop-verify only runs `node --check` / `JSON.parse` on changed `.js/.cjs/.mjs/.json`; TypeScript, Python, CSS are not checked. Hedging detection is four English regexes.
- Test evidence: test/stop-verify-hook.test.cjs (3 tests), test/compact-nudge-hook.test.cjs, test/cost-track-hook.test.cjs (7), test/bash-guard-hook.test.cjs (12).
- Maturity / limitations: reasonable guardrails; they are not completion gates.
- Architectural consequence: no hook can stop a "done" claim with failing build.
- Confidence: high

### SEC-10 Browser/e2e/a11y/perf/visual/SEO gates exist as skills, not as completion requirements
- Classification: Documentation or prompt only
- Path(s): rcode/skills/actions/4-implementation/rcode-browser-verify/SKILL.md:1-73; rcode/agents/rules/verifier/reachability-check.md; rcode/skills/seo/*
- Evidence: browser-verify requires Chrome DevTools MCP and halts without it; reachability step 10b says "start the dev server and hit the entry point" for UI phases. Nothing records screenshots, console output or network traces as artifacts, and nothing links them to VERIFICATION.md frontmatter. axe/pa11y/playwright test/percy/chromatic: 0 hits.
- Test evidence: none found
- Maturity / limitations: UI smoke check is a good idea guarded by prose.
- Architectural consequence: browser evidence is ephemeral conversation text.
- Confidence: high

### SEC-11 rcode's own CI is the only real executed gate
- Classification: Fully implemented and tested (for rcode itself)
- Path(s): .github/workflows/test.yml:45-48; .github/workflows/release.yml:42-47 ("Gate the release on a green suite", motivated by v4.4.0 shipping 8 red tests while README claimed 0 failing)
- Evidence: `pnpm install --frozen-lockfile`, `node --test`, bundle build + `node dist/rcode.js version`. This repo already learned the lesson that claims need an exit code; consumers of rcode do not get an equivalent.
- Test evidence: 87 files under test/.
- Maturity / limitations: `rcode-ci` skill (115 lines) only advises; no generated gate in the user's project is verified.
- Architectural consequence: reuse this pattern (code runs it, CI exit code is truth) as the model for the contract below.
- Confidence: high

## 4. Can an executor mark its own work complete without independent verification?

- Task level: yes. SUMMARY self-check is self-attested (SEC-08); `rcode-tools commit` records a SHA but does not run any check.
- Phase level, via the supported workflow: no, if the orchestrator LLM follows execute.md (verifier + falsifier + two greps).
- Phase level, via CLI or hand-edit: yes. `phase complete`, `phase set-status`, or editing `VERIFICATION.md` frontmatter all succeed; the one code backstop is `state sync` (and it tolerates `passed` without falsification).
- Capture mechanics today: commits -> SHA in SUMMARY and git history (code); exit codes -> not captured; test output -> pasted in conversation; screenshots -> not captured; verification -> VERIFICATION.md text; falsification -> a one-line stamp.

## 5. Scenario: agent says done; production build and browser tests fail

Walk of what rcode does, in order:
1. Executor self-check: passes if the executor (honestly or not) ticks "All tests passing (if tests were modified)". A build is run only if the planner put `npm run build` into some `<verify><automated>` (not default; templates use `npm test -- --filter=...`).
2. `run_verify_commands`: runs only the planner-declared commands; a prod-only failure (env, minification, SSR) passes if unit tests pass.
3. `code_review_gate`: reads source; does not build.
4. Regression gate: re-runs prior phases' jest/vitest files only.
5. Schema-drift: Prisma-only, non-blocking (SEC-06).
6. Verifier: static levels 1-4, reachability, spot-checks under 10 s, no server except UI smoke; falsifier reads code.
7. stop-verify: `node --check` on JS/JSON.
Result: the only paths that catch it are (a) the planner happened to write a build/e2e `<verify>`, (b) the UI smoke check happens to hit the broken path, (c) a human at `human_needed`. Estimated detection probability is low for build/e2e failures (judgement from the code paths above, not measured). Confidence medium-high; not reproduced live.

## 6. Proposal: evidence-based completion contract

Principle: an agent may *request* completion; only code may *grant* it, from evidence code produced.

1. **Gate definitions in config** (`.rcode/config.yaml` `gates:`): per gate `id`, `cmd` (argv array), `cwd`, `timeout_s`, `required_for: [task|phase|ship]`, `parser` (junit/tap/exit-only), detected defaults per project type (references/project-types.yaml already exists).
2. **`rcode-tools gate run <id>...`** (new CODE): spawns via `execFile` (no shell), enforces timeout and a hard output cap, and appends one record to `.rcode/evidence/<phase>/<ts>-<gate>.json`: `{gate, argv, cwd, exit_code, signal, started, ended, git_head, tree_dirty, stdout_tail_sha256, stdout_tail (<=4 KB), node/pm versions}`. Agents never write these files; the hook set forbids Write/Edit to `.rcode/evidence/` (pre-edit hook extended to block, since it already sees `file_path`).
3. **Completion grant** (`rcode-tools phase complete` and `task complete` refuse unless): every `required_for` gate has a record with `exit_code == 0` whose `git_head == HEAD` and `tree_dirty == false`; VERIFICATION.md `status: passed`; `falsification` record carries a different agent session id than the verifier's and a hash of the falsifier's output; no `[DERIVED]`-only must-haves; no unresolved `human_needed` items unless a human acceptance record exists.
4. **Acceptance criteria mapped to executable IDs**: each `<done>` must cite a gate id or test id; verifier checks the mapping exists (cheap, deterministic) before reading code.
5. **Browser evidence as artifacts**: `gate run e2e` (Playwright) writes trace/screenshot paths with sha256 into the record; `rcode-browser-verify` output is attached the same way. Screenshots are evidence only when produced by the tool, not pasted.
6. **Human acceptance** as a record created by `rcode-tools accept --phase N` run by the user (the harness cannot prove who typed it; pair with a commit signed by the user or an AskUserQuestion transcript hash). Replace the `human-accepted` text stamp.
7. **Fail-open rules**: missing gate config -> completion allowed only with an explicit `unverified: true` flag shown in banner and progress (matches today's honesty about `self_certified_phases`).
8. **Tests**: behavioural tests that spawn the CLI in a temp repo (pattern already used in test/bash-guard-hook.test.cjs): failing gate blocks, stale HEAD blocks, agent-written evidence file rejected.
Trade-off: adds a runner and config surface; keeps LLM verification for what code cannot judge (wiring, intent, UX) while removing it from what code can (compile, tests, exit codes).

## Unknowns
- Whether the harness populates hook payload fields (`changed_files`, `reads_in_session`, `usage`) in real sessions; tests use synthetic payloads. Not verified live.
- test/agent-behavior-eval.test.cjs and test/eval/ were not read in depth; they may cover verifier prompts.
- `rcode-ci`, `rcode-harden`, `rcode-perf`, `rcode-qa-generate-e2e-tests` skills were not read line by line.
- No live run of `/rcode-execute` was performed (read-only audit), so the false-positive scenario is derived from code and prompts, not reproduced.
- dist/ is not present in the tree, so the bundled `dist/rcode.js` behaviour was not inspected.
