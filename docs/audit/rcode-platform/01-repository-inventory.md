# 01 - Repository inventory (workstream REPO)

Scope: branch/version state, manifests, languages, build/distribution, entry points, actual artifact counts (authored vs generated vs mirrored), CI, license/contributors, dependencies, install/uninstall flow.
Method: Read/Grep/Bash only against `/home/hanzla/development/rihal-code` at HEAD `c017a1f7` (branch `fix/first-run`, dirty tree). Nothing was installed, built or modified. `node_modules/` and `dist/` do not exist locally, so nothing was executed except `node --test test/changelog-version-parity.test.cjs` (2 pass).

## 1. Git state

| Fact | Value | Source |
|---|---|---|
| Branch / HEAD | `fix/first-run` @ `c017a1f7` ("fix(execute): close 4 execute-path safety gaps ... (#1097)", 2026-09-16) | `git log -1` |
| Local `main` | == HEAD (`c017a1f7`); `origin/main` is at `219ae600` (#1115), i.e. **local main and this branch are stale vs remote** | `git rev-parse main`, `git log origin/main -1` |
| Tags | 56; newest `v4.19.1`, `v4.19.0`, `v4.18.0`, `v4.17.0`, `v4.10.0` ... | `git tag --sort=-v:refname` |
| Commits | 1,889 on HEAD ancestry; first commit 2026-04-10, HEAD 2026-09-16 (about 5 months) | `git log`, `git log --format=%ad` |
| Dirty tree | 9 modified files (`cli/install.js`, `cli/lib/install-config.cjs`, `cli/lib/memory-bank.cjs`, `.rcode/**` mirror x4, `test/install-batch5-regressions.test.cjs`, `.rcode/state.json`) + untracked `.obsidian/`, `.rcode-demo-script.{md,txt}`, `docs/audit/` | `git status --short` |
| Uncommitted install change | Adds `--model-profile` flag and a wizard "model profile" question; config marker `# Configured by rcode install wizard` when the wizard ran (#1086) | `git diff cli/install.js`, `cli/lib/install-config.cjs` |

### REPO-01 Version reconciliation: package.json 4.17.0 vs tags v4.19.1
- Classification: Fully implemented and tested (the facts are fully resolvable; the *state* is a hazard)
- Path(s): `package.json:3`; `CHANGELOG.md:6`; `git show v4.19.1:package.json`; `git merge-base --is-ancestor`
- Evidence: At HEAD `package.json` says `4.17.0` and `CHANGELOG.md` top entry is `v4.17.0 (2026-09-09)`. `v4.17.0` is an ancestor of HEAD (HEAD is `v4.17.0-13-gc017a1f7` per `git describe`). `v4.18.0` (2026-09-28), `v4.19.0` (2026-10-06), `v4.19.1` (2026-10-16) are **descendants of HEAD** (`merge-base v4.19.1 main` == `c017a1f7`; `git rev-list --count HEAD..v4.19.1` = 66 commits; `git diff --stat HEAD v4.19.1` = 718 files, +23,694/-8,564). `git show v4.19.1:package.json` reports `4.19.1`; `git show v4.19.1:CHANGELOG.md` lists 4.19.1, 4.19.0, 4.18.0 above 4.17.0. `origin/main` (`219ae600`, #1115) and `docs/readme-token-story` (`88818378`, 2026-10-17) contain the tags; the checked-out branch and the local `main` ref do not.
- Test evidence: `test/changelog-version-parity.test.cjs` (passes at HEAD; it only compares package.json to CHANGELOG, so it cannot see the stale branch).
- Maturity / limitations: **This audit describes the 4.17.0+13 tree, not the released 4.19.1.** Features from 4.18.0 (SEO OS, `rcode-seo-os`), 4.19.0 (token diet, install profiles, `doctor --tokens`), 4.19.1 (minimal global profile) are absent from HEAD source (although the *skills registry visible in the host session* lists `rcode-seo-os`, which means the globally installed rcode on this box is newer than the repo checkout). Any statement in other audit files about "installer profiles" or "minimal profile" must be checked against the right ref.
- Architectural consequence: There is no single trustworthy "current" tree: the installed global copy, `fix/first-run`, local `main`, `origin/main` and the tags disagree. Release identity is a git tag set plus a manual `npm publish` (no publish step exists in CI, see 3.4), so version truth lives in the maintainer's head/terminal.
- Confidence: high

### REPO-02 Stale mirrored installs checked into git
- Classification: Partially implemented (self-hosting mirror, drifted)
- Path(s): `.rcode/` (352 tracked files), `.cursor/rules/rcode/` (194 tracked), `.rcode/_config/manifest.yaml:2` (`version: 4.0.0`), `.rcode/backups/install-force-2026-05-07T12-29-32.tgz` (tracked binary), `scripts/sync-bin.sh`, `.gitignore:54`
- Evidence: `diff -rq rcode/<dir> .rcode/<dir>`: workflows 41 files differ + 1 source-only; references 12 differ; templates 4 differ + 6 source-only; agents 12 differ + 35 source-only (the mirror holds 12 of 46 agents); `bin/` and `data/` identical. The tracked mirror manifest still says `version: 4.0.0` while package.json is 4.17.0. `.claude/` is gitignored except `settings.json` + hook scripts (3 tracked files); locally `.claude/commands` has 116 files, `.claude/agents` 46, `.claude/skills` empty.
- Test evidence: `scripts/dogfood-check.sh` gates `rcode/bin` -> `.rcode/bin` drift only (per `scripts/sync-bin.sh` header); nothing found gating workflows/references drift.
- Maturity / limitations: Mirror is partially edited by hand/installer (4 `.rcode` files are dirty in the working tree). A workflow author editing `.rcode/workflows/*` instead of `rcode/workflows/*` loses the edit on next install, and the repo's own Claude session reads the *stale* `.rcode/workflows` copy (command files `@.rcode/workflows/<x>.md`).
- Architectural consequence: Dogfooding runs against a stale copy; "tests pass on source" does not imply "the repo's own agent behaves the same".
- Confidence: high

## 2. Manifests, languages, runtime

| Item | Fact | Source |
|---|---|---|
| Package | `@hanzlaa/rcode`, MIT, `publishConfig.access=public` | `package.json:2,72` |
| Bin | `rcode -> dist/rcode.js` (gitignored, built by esbuild) | `package.json:6-8`, `.gitignore` |
| Main | `cli/index.js` (requires devDependencies at load; only works from the bundle or after `pnpm install`) | `package.json:5`; `node cli/index.js version` failed with MODULE_NOT_FOUND here |
| Engines | `node >=18.0.0`; CI matrix 18/20/22/24 x ubuntu/macos/windows | `package.json:63`, `.github/workflows/test.yml:19-23` |
| Package manager | pnpm 10, lockfileVersion 9.0 (`pnpm-lock.yaml:1`); no package-lock.json | `.github/workflows/release.yml` |
| Scripts | `test`=`node --test`, `build`/`build:cli`=`scripts/build.cjs`, `prepack`=strip devDeps + build, `postpack`=restore, `postinstall`=`node cli/postinstall.js`, `dogfood`, `test:skills`, `dashboard` | `package.json:9-19` |
| Published files | `cli/ rcode/ server/ dist/ README.md AGENTS.md CLAUDE.md CONTRIBUTING.md` (`.rcode/`, `.claude/`, `.cursor/`, `docs/` excluded) | `package.json:20-29` |
| Languages | JS (CommonJS `.cjs`/`.js`; no TypeScript, no ESM source), Bash (`scripts/*.sh`, `.claude/hooks/*.sh`), Markdown (the bulk), YAML/JSON/CSV config | file scan |

Source line counts (excluding vendor/, node_modules, dist):

| Area | JS/CJS/sh lines | Notes |
|---|---:|---|
| `cli/` | 12,774 | largest: `install.js` 1,896, `uninstall.js` 1,060, `github-sync.js` 852, `doctor.js` 659 |
| `rcode/bin/` | 13,493 | `rcode-tools.cjs` 4,275 (monolith; `main()` is a ~400-line switch at :3821), `rcode-hooks.cjs` 1,375, 25 `lib/*.cjs` modules |
| `server/` | 16,140 | `scanner.js` 937, `orchestrator.js` 930, `dashboard.js` 355, Preact client under `server/lib/html/client/` |
| `scripts/` | 502 | build, prepack/postpack, catalog, dogfood |
| `test/` | 13,566 | 87 files in `test/` (101 tracked files incl. eval/ fixtures); about 581 `test(`/`it(` call sites |
| `rcode/**/*.md` | 120,423 | the actual product: agents, commands, workflows, skills, references |
| `docs/**/*.md` | 8,361 | |

Observation: the repo is roughly 3x more prompt-markdown (120k lines) than executable code (about 43k lines across cli+bin+server+scripts), and the executable code is dominated by the installer (cli/), the dashboard (server/) and a state CLI (bin/).

## 3. Build, distribution, CI

### REPO-03 Build and distribution pipeline
- Classification: Implemented but insufficiently tested
- Path(s): `scripts/build.cjs:1-60`, `scripts/prepack-strip.cjs`, `scripts/postpack-restore.cjs`, `cli/postinstall.js:25-125`, `.github/workflows/release.yml`
- Evidence: `build.cjs` esbuild-bundles `cli/index.js` and all devDependencies into one minified `dist/rcode.js` (`packages:'bundle'`, target node18, shebang prepended manually, chmod 755). `prepack` strips `devDependencies` from package.json (backup `package.json.prepack-backup`), `postpack` restores. The runtime `dependencies` block holds only `ws`; `@lydell/node-pty` is `optionalDependencies`. Only `cli/index.js` is bundled: `server/`, `rcode/bin/` (stdlib-only), `rcode/` content ship as raw files. `release.yml` triggers on `v*` tags and runs: tests (`pnpm test`), `pnpm run build:cli`, bundle smoke (`node dist/rcode.js version`), `node -c rcode/bin/rcode-tools.cjs`, a skill-compliance grep, builds a tar.gz, and creates a GitHub Release via `softprops/action-gh-release@v2`. **No `npm publish` step exists in any workflow** (grep for `publish` only hits a comment); npm publishing is a manual local step (consistent with the project memory note, token file not opened).
- Test evidence: release gate reruns the suite; `test/build-skills-catalog.test.cjs`; no test found for `prepack-strip`/`postpack-restore` round-trip.
- Maturity / limitations: If `postpack` fails, package.json is left without devDependencies (backup file remains). `package.json "bin"` points at a gitignored artifact, so `git clone` + `node cli/index.js` needs `pnpm install` first, and `bin` is dead until `pnpm build`. The CI `no-new-deps` job whitelists `update-notifier` which is not in package.json (stale allowlist: `.github/workflows/test.yml` ALLOWED list).
- Architectural consequence: Two execution modes exist: bundled (`dist/rcode.js`, devDeps inlined) and raw (hooks, `rcode-tools.cjs`, dashboard run raw Node against copied files). Hooks/tools being stdlib-only is what makes the per-project copies work without a package install.
- Confidence: high

### REPO-04 CI workflows
- Classification: Fully implemented and tested (CI exists); gaps noted
- Path(s): `.github/workflows/{test,dogfood,release,semantic,require-issue-link,commit-author,codeql}.y*ml` (542 lines total), `.github/dependabot.yml`, `.github/CODEOWNERS`
- Evidence: `test.yml` (push/PR to main): `node --test` on 4 Node versions x 3 OSes, "zero-dep invariant" (jq check that `dependencies` is only `ws`, devDeps whitelist), `node -c` on every `cli/` file. `dogfood.yml`: `scripts/dogfood-check.sh` (regression gates for closed issues #455-#465). `semantic.yaml`: PR title Conventional Commits (`amannn/action-semantic-pull-request@v5`). `require-issue-link.yml`, `commit-author.yaml`, `codeql.yml` (javascript, weekly Monday 06:00). Dependabot weekly for npm + github-actions. CODEOWNERS routes every path to one user (`@hanzlahabib`).
- Test evidence: n/a (CI definition).
- Maturity / limitations: Windows and macOS are exercised only via `node --test`; the `node -c` syntax check covers `cli/` only (not `rcode/bin/**` except `rcode-tools.cjs` at release, not `server/`). No lint, no type check, no coverage threshold, no secret scan found. Workflows run on PRs to `main` only; a stale local `main` is invisible to CI.
- Architectural consequence: Single-maintainer governance (CODEOWNERS bus factor 1; `git shortlog`: Hanzla Habib 2,121 + `hanzla habib` 39 + `dependabot[bot]` 11).
- Confidence: high

## 4. Entry points

| Entry | File | Role | Process |
|---|---|---|---|
| `rcode <cmd>` | `dist/rcode.js` <- `cli/index.js:24-58` | 22 subcommands: install/init, update, uninstall/remove, nuke, migrate-namespace, dashboard/serve, digest, team, agent, doctor, workflow, worktree, plan/execute/ship (aliases to `workflow show`), set-profile, set-mode, config, context, show-model, github-sync, tiers, version, help | user terminal |
| `rcode-tools.cjs` | `rcode/bin/rcode-tools.cjs` (copied to `<project>/.rcode/bin/`) | state/phase/roadmap/config/commit/memlog/brain/etc. CLI the *workflows* shell out to; prints `JSON.stringify(result, null, 2)` (`:4250`) | spawned by LLM via Bash tool, short-lived |
| `rcode-hooks.cjs` | `rcode/bin/rcode-hooks.cjs` | 13 subcommands wired to Claude Code hook events | spawned by Claude Code harness per event, short-lived |
| `rcode-slash-router.cjs` | `cli/rcode-slash-router.cjs` (copied to `~/.rcode/bin/`) | UserPromptSubmit router for Codex/Antigravity: injects command body as `additionalContext` | spawned by host CLI |
| dashboard | `server/dashboard.js` (:7717) forks `server/orchestrator.js` (:7718) | GET-only HTTP UI; orchestrator spawns agent CLIs in PTYs | long-running, loopback only |
| postinstall | `cli/postinstall.js` | on global npm/pnpm install spawns `dist/rcode.js install --global --yes --no-prompt` | npm lifecycle |

## 5. Authored vs generated vs mirrored artifacts (actual counts)

| Artifact | Authored source (`rcode/`) | Generated / copied at install | Counted from |
|---|---:|---|---|
| Agents (`rcode/agents/*.md`) | **46** (+10 files in `agents/rules/`); `team.yaml` roster lists 46 ids; spec frontmatter validated by `cli/lib/schemas.cjs` | copied to `.claude/agents/` (46 locally); `.mdc` conversions for Cursor (194 tracked in `.cursor/`); `.rcode/agents` mirror holds only 12 | `ls rcode/agents/*.md`, `grep -c "- id:" rcode/team.yaml` |
| Commands (`rcode/commands/*.md`) | **117** (thin wrappers: frontmatter + `@.rcode/workflows/<x>.md`) | `.claude/commands/rcode-*.md` (116 locally) | `rcode/commands/execute.md:11-18` |
| Workflows (`rcode/workflows/*.md`) | **131** (largest: `plan.md` 1,347 lines, `execute.md` 1,145, `execute-sprint.md` 771) | `.rcode/workflows/` | `ls`, `wc -l` |
| Skills (`rcode/skills/**/SKILL.md`) | **99**: actions 38, agents 23, core 26, dev-practices 3, seo 9 | `.claude/skills/` via `installSkills`; plus 1 generated sidebar stub (`do`) per `cli/generate-command-skills.cjs:47` | `find -name SKILL.md` |
| Skill bundles | 5 module manifests `rcode/modules/{core,dev-practices,discovery,execution,seo}.yaml` | filter plan by `--module` | `ls rcode/modules` |
| References | 94 files | `.rcode/references/` | `find` |
| Templates | 40 files | `.rcode/templates/` | `find` |
| Executable modules | `rcode/bin/lib/*.cjs` 25, `cli/lib/*.cjs` 21, `cli/*.js` 19+ | `.rcode/bin/` copy | `ls` |
| Tests | 87 `test/*.cjs` | none | `ls test` |

The "hundreds of skills" visible in a Claude session come from the **same** 117 commands + 99 skills + 46 agents being projected into several layouts, not from distinct content.

Duplication/overlap candidates (observed):
- `rcode/skills/agents/*` (23 persona skills: `fatima-qa`, `hussain-pm`...) and `rcode/agents/*.md` (46 subagents: `rcode-fatima`, `rcode-hussain-pm`...) describe the same personas twice with different names (`team.yaml:15` points `skill_path` to the skill dir and `file_path` to the agent file).
- Commands and workflows: 117 commands vs 131 workflows (14+ internal workflows; `rcode/internal-workflows.yaml`).
- Aliases: `rcode/command-aliases.yaml` plus `rcode-*`/bare-name duplicates in the session skill list (`namespace` migration `rihal-*` -> `rcode-*`; `cli/lib/namespace-migrate.cjs`, `cli/migrate-namespace.js`).
- Repo hygiene: tracked `temp/` (1.3 MB of bug notes), `audit/` (10 lens reports), `benchmarks/`, `.planning/` (330 tracked files, 3.9 MB), `image.png` (gitignored but present), `.rcode/backups/*.tgz` committed.

## 6. Install flow (cli/install.js + cli/lib/*)

Entry: `rcode install|init` -> `cli/install.js: runFromCli` (`:1878`) -> `main()` (`:1709`) -> `install(opts)` (`:354`) -> `installInner(opts)` (`:1412`).

Sequence (project install): parse args (`:162-251`) -> optional wizard (`runInstallWizard`, `:1747`) -> `resolveIde` (`cli/lib/install-ide.cjs`: explicit `--ide`; `--yes`/non-TTY installs into **every detected IDE**, else claude) -> `resolveCommitPlanning` / `resolveEnableHooks` -> existing-manifest detection + semver upgrade message (`:1431-1447`) -> `validateAndAnnotateIdes` -> `resolveInstallPlan` (`buildInstallPlan`, `filterPlanByModules`; `--dry-run`/`--list-files` exits here) -> optional `--force-overwrite` tarball backup (`createInstallBackup`, `:1467`) -> `sweepStaleInstalledFiles` if `--force` (`:1488`) -> load prior hashes if `--non-destructive` -> `copyInstallPlanFiles` (`:1201`) -> conflict resolution (`:1310`) -> dedupe vs `~/.claude/commands` (`:645`) -> `writeInstallConfigAndState` (config.yaml, manifest.yaml, state.json) -> `installSkills` + sidebar stubs -> `files-manifest.csv` (sha256 per file) -> `seedStarterPlanning` (.planning/ROADMAP+STATE) -> `installBrainScaffold` -> `ensureRcodeGitignore` (BEGIN/END block) -> `ensureRcodePreCommitHook` (marked block in `.git/hooks/pre-commit`) -> `ensureRcodeSettingsHooks` (merge into `.claude/settings.json`) -> `ensureRcodePreferredCommandRule` (marked block in `CLAUDE.md`, and `AGENTS.md` for codex) -> detached background `node .rcode/bin/rcode-tools.cjs brain pull` (`:1680-1695`, `spawn(... detached, stdio ignore).unref()`) -> summary + health check.

Files created/modified in a project (claude IDE): `.claude/{agents,commands,skills}/rcode-*`, `.claude/settings.json` (merge), `.rcode/{workflows,references,bin,data,templates,agents-rules,brain,_config,config.yaml,state.json}`, `.planning/{ROADMAP,STATE}.md`, `.gitignore` (block), `.git/hooks/pre-commit` (block), `CLAUDE.md` (block), `AGENTS.md` (codex), `.rcode/.install.lock` (transient). Cursor writes `.cursor/rules/rcode/{agents,commands}/*.mdc`; gemini `.gemini/rcode/`; windsurf `.windsurf/rules/rcode/`; antigravity `.antigravity/rcode/` (project mode skips it unless `--global`, `:571-600`); vscode/codex/grok map to the claude layout (`cli/lib/install-ide.cjs:120-290`).

Global mode (`--global`, also automatic via `postinstall` on `npm i -g`): target `~/.claude`, writes the same read-only tooling + skills + a manifest, skips per-project artifacts, and for Codex/Antigravity installs home-dir slash-router hooks (`installNativeHomeSlashCommands`, `:1566`). `postinstall` is skipped when `CI` or `NODE_ENV=test`, or `RCODE_NO_POSTINSTALL=1` (`cli/postinstall.js:67-75`); it writes `~/.claude/.rcode-install-receipt` (`:98-110`).

### REPO-05 Install idempotency and user-customization preservation
- Classification: Implemented but insufficiently tested
- Path(s): `cli/install.js:1201-1285` (copy loop), `:1488` (sweep), `:409-448` (lock), `cli/lib/install-manifest.cjs:216-274` (`sweepStaleInstalledFiles`), `cli/lib/install-hooks.cjs:94-196,213-300,462-530`
- Evidence:
  - Idempotent: files with identical sha256 are skipped (`:1246-1252`); marked blocks in `.gitignore`/`CLAUDE.md`/`pre-commit` are spliced by BEGIN/END sentinel and re-spliced on re-run; settings hooks are merged additively and superseded rcode-owned entries are replaced by subcommand (`install-hooks.cjs:131-176`); atomic writes via `writeFileAtomic` for settings/hook files.
  - Customization: `*.local.{md,mdc,json,yaml,...}` is never swept (`install-manifest.cjs:235`); `neverSweep` protects `config.yaml`, `state.json`, `.planning/` (`:230`); `--non-destructive` preserves files whose current hash differs from the prior manifest hash and aborts if the manifest is unreadable (`install.js:1495-1520`); `rcode-tools customize` provides `.rcode/custom/` workflow overrides.
  - **Default is not non-destructive.** `nonDestructive:false` (`:181`). If a destination file differs and the run is `--yes` or `--non-destructive` is off with `opts.yes` true, the conflict branch at `:1255` (`if (!opts.yes && !opts.nonDestructive)`) is skipped and execution falls to `fs.writeFileSync(destPath, ...)` at `:1280`, **silently overwriting local edits with no backup** (backup only on `--force-overwrite`, `:1467`). The interactive path buffers conflicts instead. `postinstall` runs with `--yes`.
  - **`--force` sweep deletes by manifest membership, not by hash.** `sweepStaleInstalledFiles` removes any previously-installed file absent from the new plan even if the user edited it (only `.local.*` and a short denylist are exempt).
  - Concurrency: `.rcode/.install.lock` via `openSync(wx)` + PID liveness (`:409-448`); skipped for `--global` (`:375-380`), so concurrent global installs (e.g. postinstall + manual) are not serialized.
- Test evidence: `test/install-matrix.test.cjs`, `install-batch5-regressions.test.cjs` (dirty, +87 lines), `install-skills-dedup.test.cjs`, `postinstall-units.test.cjs`, `hook-supersede.test.cjs`, `prompt-router-install.test.cjs`.
- Maturity / limitations: strong marker-block discipline; weak defaults for edited managed files.
- Architectural consequence: rcode treats `.claude/commands|agents` and `.rcode/workflows` as *owned, overwritable build output*. Real customization must go through `.local.*` or `.rcode/custom/`, which most users will not know.
- Confidence: high

### REPO-06 Install behavior on dirty trees, Windows, WSL, macOS (code inspection only)
- Classification: Partially implemented
- Path(s): `cli/lib/homedir.cjs:17-21`, `cli/lib/install-hooks.cjs:462-480`, `cli/lib/fsutil.cjs`, `rcode/bin/lib/state-io.cjs:227`, `.github/workflows/test.yml:19-23`
- Evidence: Dirty git tree: the installer never inspects `git status`; it writes into tracked/untracked files regardless (no "clean tree required" gate found). Git hooks: `pre-commit` install requires `.git` to be a *directory* (`statSync(...).isDirectory()`), so worktrees/submodules (`.git` file) are skipped silently (`skipped-no-git`); `core.hooksPath` (husky etc.) is ignored. The injected hook runs `git add .rcode/state.json` inside the user's commit (`:486`). Windows: `homedir()` prefers `$HOME` over `os.homedir()` (#889) so git-bash and HOME-redirected tests agree; hook commands are `sh -c '... exec node "$H" ...'` (`install-hooks.cjs:133` comment), which needs a POSIX `sh` on PATH (not guaranteed under plain cmd/PowerShell Claude Code); `state-io.cjs:227` uses `execSync('sleep 0.05')` as its lock backoff, which does not exist on cmd.exe. WSL/Linux/macOS: standard POSIX paths; `.claude/hooks/*.sh` are bash. CI runs the test-suite on windows-latest and macos-latest, but only `node --test` (hooks via `sh` are exercised only if the test spawns them).
- Test evidence: `test/install-matrix.test.cjs`; Windows-specific `isPathInside` in postinstall (`cli/postinstall.js:13-19`); no Windows test of the hook command shape found.
- Maturity / limitations: Unable to verify actual Windows runtime behavior (no Windows runner available).
- Architectural consequence: Windows is "tested for the CLI, assumed for the hooks".
- Confidence: medium

## 7. Uninstall and destructive operations

### REPO-07 Uninstall / nuke / purge surface
- Classification: Implemented but insufficiently tested
- Path(s): `cli/uninstall.js:1-60,92-130,384-460,671-1020`, `cli/nuke.js:1-30,317-409`, `cli/lib/fsutil.cjs` (`safeRmSync`), `test/uninstall-units.test.cjs`, `uninstall-purge.test.cjs`
- Evidence: `rcode uninstall` removes `.claude/skills/rcode-*`, commands, agents, cursor/windsurf/antigravity rule files, the rcode block in AGENTS.md, the rcode block of `.git/hooks/pre-commit` (file deleted if rcode-only), the brain dir, and optionally `.rcode/` (`--delete-state`) and with `--purge`/`--all` also `.planning/` and the gitignore block (`:945-957`); a pre-delete tarball is made so `.rcode/` and `.planning/` are recoverable (`:440-460`, issue #683). `safeRmSync` refuses symlinks resolving outside the project root. `rcode nuke` is **dry-run by default** (`--yes` to execute; `--include-planning` to also remove CWD `.planning/`), removes global npm/pnpm packages, `~/.claude` rcode artifacts and `~/.rcode` (`cli/nuke.js:334-360,377-401`) and guards running from inside the rcode source repo.
- Gaps: (1) uninstall does **not** remove the rcode entries from `.claude/settings.json` (no `settings.json` handling in `cli/uninstall.js`; only antigravity JSON is unhooked at `:809`), leaving dead hook commands; they are inert because the command is `[ -f "$H" ] && exec node "$H" ... || exit 0`. (2) The `CLAUDE.md` managed block written by install (`ensureRcodePreferredCommandRule`) is not stripped (uninstall handles `AGENTS.md` only at `:848-853`). (3) `--purge` deletes `.planning/` which may be committed user data; mitigated by the tarball and the `[y/N]` prompt unless `--yes`.
- Test evidence: `uninstall-units`, `uninstall-purge`, `hook-supersede`.
- Architectural consequence: install and uninstall are not symmetric; residue is by design low-risk but not zero.
- Confidence: high (gaps 1-2: medium, based on absence in grep of `cli/uninstall.js`)

## 8. Dependencies and third-party code

See `dependency-inventory.csv`. Summary: 1 runtime dependency (`ws@8.21.0`), 1 optional native (`@lydell/node-pty@1.2.0-beta.12`, prebuilt binaries for darwin/linux/win32), 8 dev/build dependencies all bundled into `dist/rcode.js` (`@clack/prompts`, `diff`, `esbuild`, `fast-glob`, `nanospinner`, `picocolors`, `semver`, `zod`), 3 vendored client libs (`preact`, `preact-hooks`, `htm`) in `server/lib/html/client/vendor/`, 2 CDN-loaded browser libs with SRI (xterm 5.3.0, xterm-addon-fit 0.8.0, `server/lib/html/shell.js:37-40`), 7 GitHub Actions. No `node_modules/` to confirm licenses; license values in the CSV are from general knowledge, not repo files, and flagged accordingly.

### REPO-08 CDN dependency in a "local" dashboard
- Classification: Implemented but insufficiently tested
- Path(s): `server/lib/html/shell.js:37-40`
- Evidence: the dashboard page loads xterm CSS/JS and the fit addon from `cdn.jsdelivr.net` with `integrity=` hashes and `crossorigin`. The Preact SPA itself is vendored locally.
- Test evidence: `test/dashboard-boot.test.cjs`, `dashboard-e2e.test.cjs` (not inspected for offline behavior).
- Maturity / limitations: the interactive terminal panel needs internet access; offline the terminal view fails while the rest works.
- Architectural consequence: contradicts the "no external framework dependency on the client" rule only in letter; it is a runtime network dependency for one feature.
- Confidence: high

## 9. Licence, contributors, governance
- License: MIT, "Copyright (c) 2026 Hanzla Habib" (`LICENSE:1-3`). `ATTRIBUTION.md` exists (not audited here).
- Contributors (`git shortlog -sn --all`): Hanzla Habib 2,121; hanzla habib 39; dependabot[bot] 11. Effectively a single maintainer; CODEOWNERS is one handle for every path.
- Governance files: `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, issue templates, PR template, `AGENTS.md`/`CLAUDE.md` (agent behavior rules; CLAUDE.md in the repo forbids pushes without approval and demands Conventional Commits).

## 10. Unknowns
- Actual contents/behavior of `dist/rcode.js` (not built locally; size unknown).
- Real behavior on Windows/macOS for hook commands and the `sleep` lock backoff.
- Whether the globally installed `~/.claude` copy on this machine equals v4.19.1 (the host session's skill list includes `rcode-seo-os`, a 4.18.0 feature, which is absent at HEAD).
- License text of third-party packages (no `node_modules`).
- Whether `ATTRIBUTION.md` discloses sources consistently with `package.json` license metadata.
