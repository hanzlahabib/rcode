# Nizam (nizamify)

Skills and agents that take a coding task from request to verified result, with only as much process as the task
needs. Works in Claude Code and Codex. Plain files, no dependencies, no background processes, no hooks.

```bash
npx nizamify install
```

Restart your IDE session, then:

```text
/nzm-do add rate limiting to the login endpoint
```

## Commands

| Command | What it does |
|---|---|
| `/nzm-do <task>` | The one to remember. Sizes the task, then does it: directly if small, with a plan if large. |
| `/nzm-plan <goal>` | Writes an executable plan to `.planning/plans/`. |
| `/nzm-execute [plan]` | Works through a plan, checks each task, and ends with an independent review. Resumes where it stopped. |
| `/nzm-review [target]` | Reviews a diff, branch, PR or plan. Add `--security` or `--fix`. |
| `/nzm-research <question>` | Market, industry or technical research with sources. |
| `/nzm-status` | Where the work stands and the next step. |
| `/nzm-herdr-orchestration` | Runs parallel agents in herdr panes and merges their work. |

You can also describe what you want; the matching skill loads by itself.

## Agents

The skills start these when a fresh context helps. In Codex, which has no agent files, the skills do the work themselves.

| Agent | Role |
|---|---|
| `nzm-planner` | Explores the code and writes a plan. |
| `nzm-executor` | Implements one task from a plan and verifies it. |
| `nzm-reviewer` | Reviews with fresh eyes and reports only defects it can prove. |
| `nzm-security` | Looks for exploitable paths, as an attacker would. |

## Install, update, uninstall

```bash
npx nizamify install                     # for every project, in your home directory
npx nizamify install --project           # for the current project only
npx nizamify install --ide claude,codex  # Codex as well
npx nizamify update                      # fetch and install the latest release
npx nizamify doctor                      # check the installation
npx nizamify uninstall                   # remove it
```

Add `--dry-run` to `install`, `update` or `uninstall` to see the changes first. With a global package install, the
command is also available as `nzm`.

Install writes to `.claude/skills/nzm-*`, `.claude/agents/nzm-*.md` and `.nzm/install.json`, nothing else.
Files you edited, and files left by older versions, are moved to `.nzm/backup/` and never deleted. Your own files are
not touched, even if their names start with `nzm-`.

Coming from version 4 or older? Read the [migration note](docs/migration-v5.md).

## Development

```bash
node --test                      # the whole suite; nothing to install
bash scripts/dogfood-check.sh    # install and uninstall the packed release
```

Skills are in `nzm/skills/`, agents in `nzm/agents/`, the installer in `cli/`.

MIT, by [Hanzla Habib](https://github.com/hanzlahabib).
