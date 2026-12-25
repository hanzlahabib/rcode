# Installing orva

Package: [`orva`](https://www.npmjs.com/package/orva) on npm.
Current version: **v4.4.4** (2026-06-27).

---

## Quick start

In any project directory (existing codebase OR empty folder):

```bash
pnpm dlx orva install
```

That's it. One command ships everything. No global install needed — `pnpm dlx` runs the latest published version every time.

> **Node 18+ / npm 11.x users:** We recommend pnpm — npm 11.x introduced breaking changes to `npx` that can cause `dlx`-style installs to fail or produce stale caches. Install pnpm once and use it for all orva commands:
> ```bash
> npm install -g pnpm
> pnpm dlx orva install
> ```

### Install footprint & isolation (FIXLIST #13)

| Kind | What it touches | How to preview / limit |
|------|-----------------|------------------------|
| **Project** (`orva install`) | `.orva/`, IDE surfaces (`.claude/` / `.cursor/` / …), `.planning/` stubs — can be hundreds of files on `full` | Prefer `--profile minimal`; always `--dry-run` first |
| **Global** (`orva install --global` or `npm i -g`) | `~/.claude` + `~/.orva` (shared across projects) | Opt out of npm postinstall: `ORVA_NO_POSTINSTALL=1` or `npm i -g orva --orva-no-postinstall` |
| **Cleanup** | project: `orva uninstall [--purge]`; everywhere: `orva nuke` (dry-run until `--yes`) | |

Project install does **not** require a prior global install. Global writes are for hosts that only read home-dir commands (Codex/Grok) or for convenience after `npm -g`.

---

## What gets installed

After the command completes, your project has:

| Path | What's inside |
|------|---------------|
| `.orva/` | Config, workflows, references, binary CLI (`orva-tools.cjs`) |
| `.claude/agents/` | Subagents: 16 in the `minimal` profile, 46 in `full` (Sadiq, Waleed, Layla, Fatima, etc.) |
| `.claude/commands/` | Slash commands: 39 in `minimal`, 117 in `full` (`/orva-plan`, `/orva-council`, ...) |
| `.claude/skills/` | Phrase-activated skills: 8 in `minimal`, 101 in `full` (some are hidden twins of a command and cost no listing tokens) |
| `.planning/` | Your project's artifacts land here (councils, plans, sprints, summaries) |
| `orva/brain/` | orva standards pulled from upstream — populated via `orva-tools brain pull` |

---

## What gets committed vs ignored

On first install, orva automatically updates your project's `.gitignore` so you commit the **work**, not the **methodology**. If you already have a `.gitignore`, orva appends its block — your existing entries are preserved.

Interactive installs also prompt you on `.planning/` specifically — you choose whether to commit PRDs, roadmaps, sprints, SUMMARY files (default yes) or keep them local (`--no-commit-planning`). You can flip this later at any time.

| Path | Commit? | Why |
|------|:-------:|-----|
| `.orva/config.yaml` | ✅ commit | Your project's chosen mode, language, profile, commit_planning — collaborators should see the same |
| `.orva/state.json` | ✅ commit | Decisions log, roadmap pointer, blockers — this is your project's memory |
| `.orva/brain/sources.yaml` | ✅ commit | Brain source manifest — collaborators pull the same content |
| `.planning/` | ✅ commit *(toggle-able)* | PRD, roadmap, sprints, SUMMARY.md — the actual thinking. Set `commit_planning: false` in config to gitignore instead. |
| `.claude/` | ❌ ignored | Installed skills/agents/commands — regenerate with `orva install` |
| `.orva/bin/`, `.orva/workflows/`, `.orva/references/`, `.orva/commands/`, `.orva/skills/` | ❌ ignored | Methodology files — re-installed on every update |
| `.orva/brain/orva-github/`, `.orva/brain/orva-docs/`, `.orva/brain/best-practices/` | ❌ ignored | Pulled orva standards — refresh with `orva brain pull` |
| `.orva/state.json.lock`, `.planning/debug/`, `.planning/_backup/` | ❌ ignored | Runtime noise |

### Flipping commit_planning after install

If you want to change the commit policy for `.planning/` after install:

```bash
# Stop committing planning artifacts:
node .orva/bin/orva-tools.cjs config-set commit_planning false
node .orva/bin/orva-tools.cjs gitignore refresh

# Start committing them again:
node .orva/bin/orva-tools.cjs config-set commit_planning true
node .orva/bin/orva-tools.cjs gitignore refresh
```

`gitignore refresh` reads `.orva/config.yaml` and rewrites the orva-managed block in `.gitignore`. It's idempotent — safe to run any time, and leaves your non-orva gitignore entries untouched.

The orva block in `.gitignore` is marked with a sentinel comment:
```
# ===== orva-managed gitignore block (pnpm dlx orva install) =====
```
Re-running install is idempotent — it detects the marker and skips re-appending. Safe to customize entries inside the block, but edits can be overwritten if you ever `sed` it out.

### Manually commit everything anyway?

Remove the orva block from `.gitignore`. You own your repo. Just know that every `orva update` will produce large diffs.

---

## Editor support matrix

| Editor | `--ide` | What gets written | Status |
|--------|---------|------------------|:------:|
| Claude Code (CLI + desktop app) | `claude` *(default)* | `.claude/agents/`, `.claude/commands/orva/`, `.claude/skills/` | ✅ v4 |
| Cursor | `cursor` | `.cursor/rules/orva-*.mdc` | ✅ v4 |
| Gemini CLI | `gemini` | `.gemini/orva/` | ⏳ planned |
| VS Code *with* Claude Code extension | `claude` | Same as Claude Code — extension reads `.claude/` | ✅ v4 |
| VS Code native | `vscode` | `.vscode/` integration | ✅ v4 |
| Antigravity | `antigravity` | `.antigravity/` | ✅ v4 |
| Windsurf | `windsurf` | `.windsurf/` | ✅ v4 |
| OpenAI Codex CLI | `codex` | `.orva/` + (on `--global`) `~/.codex/hooks.json` router + `~/.orva/slash-commands/` | ✅ `/orva-*` via UserPromptSubmit hook — see Codex section below |
| Grok (xAI) | `grok` | Reads global `~/.claude/commands/` (Claude-compatible) | ✅ `/orva-*` via a global `~/.claude` install |

Passing an unsupported `--ide` value prints a clear error with workaround guidance.

### Gemini CLI — planned, not yet implemented

`--ide gemini` is tracked but not yet available. When you pass it, the installer exits with an explanation and a workaround.

**Workaround (manual):** Copy the `.gemini/` config from another orva-enabled project, or bootstrap it from a Claude Code install:

```bash
# 1. Install via Claude Code as normal
pnpm dlx orva install --ide claude

# 2. Create the Gemini config directory and add a GEMINI.md pointer
mkdir -p .gemini
cp .claude/CLAUDE.md .gemini/GEMINI.md   # adapt as needed for Gemini context
```

Track the Gemini IDE implementation in the project issue tracker. When it ships, `pnpm dlx orva install --ide gemini` will write `.gemini/orva/` automatically.

### Codex CLI — slash commands via the UserPromptSubmit hook

Codex has no file-based slash-command *menu*, but it does support a `UserPromptSubmit`
hook. orva installs a router into `~/.codex/hooks.json` that, when you **type**
`/orva-<name> [args]`, injects the matching command body into the turn.

Two requirements (both easy to miss):

```bash
# 1. Install GLOBALLY targeting codex — the hook + command bodies are global
#    (~/.codex/hooks.json, ~/.orva/slash-commands/). A project-local install
#    does NOT wire them (the installer now warns you — see #908).
pnpm dlx orva install --global --ide codex

# 2. Make sure codex hooks are enabled in ~/.codex/config.toml:
#    [features]
#    hooks = true
```

Then **reload your Codex session** and type a command, e.g. `/orva-add-phase`.

> **No autocomplete.** `/orva-*` will *not* appear in Codex's `/` menu — Codex has no
> file-based slash-command list. You type the full command; the hook does the rest.

**Grok** is Claude-Code-compatible and reads `~/.claude/commands/`, so a global
`pnpm dlx orva install --global` makes `/orva-*` available there directly.

---

## Pick your install flavor

### Default — minimal profile, guided mode
```bash
pnpm dlx orva install
```

- Profile: `minimal` (new project installs): 19 agents, 40 commands, 8 skills, about 2.1k tokens of fixed context per turn
- Mode: `guided` (skills halt at menus for user input)
- Language: English
- Model profile: `balanced`
- IDE: `claude` (Claude Code native)

### Install profiles — `minimal` or `full`

Claude Code lists every installed command, skill and agent description on every turn, so the installer only writes the listed surfaces your core loop needs by default. Workflows, references, the CLI and templates always install, so nothing dangles.

| Profile | Agents | Commands | Skills | Fixed listing cost |
|---------|--------|----------|--------|--------------------|
| `minimal` (default) | 19 | 40 | 8 | about 2.1k tokens |
| `full` | 46 | 117 | 101 | about 8.0k tokens |

`minimal` covers init, new-project, plan, execute, verify-phase, discuss-phase, research-phase, status, next, quick, review, ship, debug, the memory commands, and the agents those workflows spawn. `full` adds the council and persona agents, the SEO and frontend skills, and the rest of the command set. The exact lists live in `orva/profiles.yaml`.

```bash
pnpm dlx orva install --profile full      # new install, everything
pnpm dlx orva install --profile full      # on an existing minimal install: adds the missing files
pnpm dlx orva install --profile minimal --force   # on an existing full install: lists the files to remove, backs up, then removes them
```

- The chosen profile is saved as `profile:` in `.orva/_config/manifest.yaml` and reused by `update`.
- Installs made before profiles existed have no `profile:` line and are treated as `full`: `update` removes nothing and prints how to switch.
- `--global` installs (including the npm postinstall) default to `minimal`, like project installs. Pass `--profile full` for everything. To slim an existing full global install: `orva install --global --profile minimal --force` (lists removals, backs up, removes only orva-owned files from the manifest).
- Switching down never happens silently: without `--force` it only prints the removal list.

### Install purposes — pick what orva is for

`minimal` is the core plan/build/verify loop. A purpose adds one themed bundle of commands, skills and agents on top of it, so you can install orva for SEO work without paying for the council, or for UI work without the audit commands. In an interactive terminal the installer asks "What will you use orva for?" (multi-select, nothing selected = core loop only). With `--yes`, in CI or without a TTY there is no prompt and the default stays `minimal`.

| Purpose | Adds | Fixed listing cost (with core) |
|---------|------|-------------------------------|
| core (always) | the `minimal` set | about 2.1k tokens |
| `frontend` | `ui-review`; frontend-design, UX design, browser-verify, theme-system, React/Next.js practices; Haitham, Layla, Zahra, UI auditor | about 2.7k |
| `seo` | SEO OS, audits, content factory/writer, growth orchestrator, site builder, local SEO, domain and market research; Hanzla, Haitham, Noor, Layla, Mariam, Zahra | about 2.9k |
| `strategy` | council, discuss, brainstorm, PRD/architecture/epics/stories, sprint planning, correct-course, retrospective; the persona agents | about 3.8k |
| `audits` | audit, lens-audit, secure-phase, karpathy-audit, dependency/i18n/cross-platform/observability auditors, QA skills; the security and audit agents | about 3.3k |
| `full` | everything | about 8.0k |

Exact lists live under `purposes:` in `orva/profiles.yaml`; `node scripts/token-budget.cjs` measures every bundle and CI fails if one grows past its limit.

```bash
pnpm dlx orva install --purpose seo                 # core + SEO
pnpm dlx orva install --purpose seo,frontend        # several at once
pnpm dlx orva install --purpose audits              # later: adds audits, keeps what you have
pnpm dlx orva install --profile minimal --purpose seo --force   # replace the set; lists removals, backs up first
```

Rules:

- `--purpose a,b` is additive: it unions with the purposes already recorded. `--purpose full` is the same as `--profile full`.
- `--profile full` wins over any `--purpose`. `--profile minimal --purpose a,b` means exactly `a,b`; anything it drops needs `--force` (a backup tarball is created first), the same gate as `full` to `minimal`.
- Purposes are saved as `purposes: [seo, frontend]` next to `profile: minimal` in `.orva/_config/manifest.yaml`; `update` re-applies them and never drops one.
- Existing installs change only when you pass `--purpose` or `--profile`. A pre-profile (full) install stays full. A `--global` install with no recorded profile starts `minimal`.

### Different IDE
```bash
pnpm dlx orva install --ide claude       # default
pnpm dlx orva install --ide cursor
pnpm dlx orva install --ide gemini
pnpm dlx orva install --ide vscode
pnpm dlx orva install --ide antigravity
pnpm dlx orva install --ide windsurf
```

### Subset of skills — module-based install
```bash
pnpm dlx orva install --module core         # council + quick-sync only
pnpm dlx orva install --module execution --force
pnpm dlx orva install --module discovery --force
```

Use `--force` when adding a second module on top of an existing install (skips the "already installed" check).

### Pin a specific version
```bash
pnpm dlx orva@4.0.0 install
```

Version-pinned installs are reproducible — collaborators on the same repo get the same skills + agents.

---

## After install — first 5 minutes

Start a Claude Code session in your project:

```bash
claude   # or open the project in the Cursor / Gemini variant
```

Then try any of these to kick the tires:

```
/orva-status           — one-line dashboard
/orva-progress         — full progress view with Route A/B/C next-up
/orva-council what should we build first?
/orva-create-prd for a task management feature
```

If this is a new project, start with:

```
/orva-scaffold-project      — guided project init
/orva-create-prd            — PRD through structured facilitation
/orva-new-milestone         — design the M1..Mn roadmap from the PRD
/orva-create-epics-and-stories   — break M1 into sprint-ready stories
/orva-sprint-planning       — capacity-gated sprint plan
/orva-dev-story             — implement one story end-to-end
/orva-progress              — see where you are, what's next
```

---

## Updating

```bash
pnpm dlx orva update
```

That pulls the latest methodology + refreshes the brain content (see `orva/brain/`). Your project's `.orva/config.yaml` and `.orva/state.json` are preserved — only the methodology files get refreshed.

To pin to a specific version on update:

```bash
/orva-update v4.0.0   # inside a Claude session
```

---

## Yolo mode (autonomous, less halt-at-menu)

Default mode is `guided` — skills stop at decision menus and wait for you. If you want skills to auto-advance using the best inference from context:

Edit `.orva/config.yaml`:
```yaml
mode: yolo
```

Yolo still respects the research citation rule, state sync rule, and capacity gate. It only bypasses confirmation menus. See [`docs/running-autonomously.md`](running-autonomously.md).

---

## Uninstalling

orva is pure file-shipping with no persistent runtime. To remove:

```bash
rm -rf .orva/ .claude/ .planning/ orva/brain/
```

Your git history of your own project's artifacts in `.planning/` is yours — back up before `rm -rf` if you want to keep them.

---

## Troubleshooting

### `command not found: claude`
Install Claude Code first: see https://claude.ai/code. orva is a package you install *into* a supported IDE/CLI (Claude Code, Cursor, Codex, VS Code, Windsurf, Antigravity, Grok) — it doesn't ship the IDE itself. **Gemini CLI install is not implemented yet** (see the editor support matrix above).

### Install succeeds but skills don't activate
Surfaces differ by `--ide`: Claude Code / VS Code extensions / Grok look under `.claude/`; Cursor under `.cursor/rules/`; Codex uses typed `/orva-*` via hooks (no menu). Restart the host after install. Claude Code: `Cmd+Shift+P → Reload Window`.

### `pnpm dlx orva` hangs at "resolving packages"
npm registry mirror issue. Try `npm config set registry https://registry.npmjs.org/` then re-run.

### Collaborator on the same repo sees different skills
Someone ran `orva update` and the other hasn't. Either commit the `.orva/` changes (they're git-friendly) or standardize on a pinned version.

### Want to uninstall one module but keep others
Not yet supported. Re-install with only the modules you want via `--module` flags + `--force`.

### Both `orva-*` and `rihal-*` skills/commands appear (roster bloat)
That doubles context every turn (FIXLIST #12). The installer warns when it sees both. Cleanup (backs up under `~/.claude/.orva-backup/` first; only removes legacy entries that already have an `orva-*` twin):

```bash
orva doctor                     # warns with counts
orva migrate-namespace          # dry-run
orva migrate-namespace --yes    # execute
```

`orva update` runs the same migration after refreshing package files.

---

## Namespace coexistence

When both `orva-*` and `rihal-*` namespaces are installed, the skill and command rosters effectively double because the two sets contain near-identical content under different prefixes. This can make the slash-command picker and skill list harder to navigate. If you only need one workflow style, remove the other namespace's files (or reinstall with a single namespace) to keep things lean. The installer will print a yellow warning to stderr when it detects both namespaces present at once.

## Dry run

Pass `--dry-run` (or its alias `--list-files`) to preview every path that would be created or copied, without writing anything to disk. The installer prints `DRY RUN: the following paths would be written:` followed by one `  + <path>` line per file, then exits with code 0. This is useful for auditing what a fresh install or upgrade would touch before you commit to it. Combine with `--yes` and `--ide` to get a non-interactive listing: `npx orva install --dry-run --yes --ide claude`.

---

## Next

- Read [`docs/what-is-orva-code.md`](what-is-orva-code.md) for the product story.
- Read [`docs/TIERS.md`](TIERS.md) to pick what to try first.
- Read [`docs/ROADMAP.md`](ROADMAP.md) to see where this is going.
- If you want to contribute, read [`CONTRIBUTING.md`](../CONTRIBUTING.md) — per-role guide.
