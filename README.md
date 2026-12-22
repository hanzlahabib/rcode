# rcode

Skills and agents that take a coding task from request to verified result, with only as much process as the task
needs. Works in Claude Code and Codex. Plain files, no dependencies, no background processes, no hooks.

```bash
npx nizamify install
```

Restart your IDE session, then:

```text
/rcode-do add rate limiting to the login endpoint
```

## Commands

| Command | What it does |
|---|---|
| `/rcode-do <task>` | The one to remember. Sizes the task, then does it: directly if small, with a plan if large. |
| `/rcode-plan <goal>` | Writes an executable plan to `.planning/plans/`. |
| `/rcode-execute [plan]` | Works through a plan, checks each task, and ends with an independent review. Resumes where it stopped. |
| `/rcode-review [target]` | Reviews a diff, branch, PR or plan. Add `--security` or `--fix`. |
| `/rcode-research <question>` | Market, industry or technical research with sources. |
| `/rcode-status` | Where the work stands and the next step. |
| `/rcode-herdr-orchestration` | Runs parallel agents in herdr panes and merges their work. |

You can also describe what you want; the matching skill loads by itself.

## Agents

The skills start these when a fresh context helps. In Codex, which has no agent files, the skills do the work themselves.

| Agent | Role |
|---|---|
| `rcode-planner` | Explores the code and writes a plan. |
| `rcode-executor` | Implements one task from a plan and verifies it. |
| `rcode-reviewer` | Reviews with fresh eyes and reports only defects it can prove. |
| `rcode-security` | Looks for exploitable paths, as an attacker would. |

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
command is also available as `rcode`.

Install writes to `.claude/skills/rcode-*`, `.claude/agents/rcode-*.md` and `.rcode/install.json`, nothing else.
Files you edited, and files left by older versions, are moved to `.rcode/backup/` and never deleted. Your own files are
not touched, even if their names start with `rcode-`.

Coming from version 4 or older? Read the [migration note](docs/migration-v5.md).

## Development

```bash
node --test                      # the whole suite; nothing to install
bash scripts/dogfood-check.sh    # install and uninstall the packed release
```

Skills are in `rcode/skills/`, agents in `rcode/agents/`, the installer in `cli/`.

MIT, by [Hanzla Habib](https://github.com/hanzlahabib).
