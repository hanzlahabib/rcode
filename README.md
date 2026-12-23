# Orva

Skills and agents that take a coding task from request to verified result, with only as much process as the task
needs. Works in Claude Code and Codex. Plain files, no dependencies, no background processes, no hooks.

```bash
npx orva install
```

Restart your IDE session, then:

```text
/orva-do add rate limiting to the login endpoint
```

## Commands

| Command | What it does |
|---|---|
| `/orva-do <task>` | The one to remember. Sizes the task, then does it: directly if small, with a plan if large. |
| `/orva-plan <goal>` | Writes an executable plan to `.planning/plans/`. |
| `/orva-execute [plan]` | Works through a plan, checks each task, and ends with an independent review. Resumes where it stopped. |
| `/orva-review [target]` | Reviews a diff, branch, PR or plan. Add `--security` or `--fix`. |
| `/orva-research <question>` | Market, industry or technical research with sources. |
| `/orva-status` | Where the work stands and the next step. |
| `/orva-herdr-orchestration` | Runs parallel agents in herdr panes and merges their work. |

In Codex, type `$orva-do` instead of `/orva-do`. You can also describe what you want; the matching skill loads by itself.

## Agents

The skills start these when a fresh context helps. They are not installed for Codex, where the skills do the work themselves.

| Agent | Role |
|---|---|
| `orva-planner` | Explores the code and writes a plan. |
| `orva-executor` | Implements one task from a plan and verifies it. |
| `orva-reviewer` | Reviews with fresh eyes and reports only defects it can prove. |
| `orva-security` | Looks for exploitable paths, as an attacker would. |

## Install, update, uninstall

```bash
npx orva install                     # for every project, in your home directory
npx orva install --project           # for the current project only
npx orva install --ide claude,codex  # Codex as well
npx orva update                      # fetch and install the latest release
npx orva doctor                      # check home and the current directory
npx orva doctor --project            # check the current project only
npx orva uninstall                   # remove it, for every IDE
```

Add `--dry-run` to `install`, `update` or `uninstall` to see the changes first. Only `install` and `update` take
`--ide`. With a global package install, the command is also available as
`orva`.

Install adds `.claude/skills/orva-*`, `.claude/agents/orva-*.md` (`.agents/skills/orva-*` for Codex) and
`.orva/install.json`. It also removes what older versions left, including the sections they added to files such as
`CLAUDE.md`. Old and edited files are saved in `.orva/backup/` first. Your other files are not touched, even if their
names start with `orva-`.

Coming from version 4 or older? Read the [migration note](docs/migration-v5.md).

## Development

```bash
node --test                      # the whole suite; nothing to install
bash scripts/dogfood-check.sh    # install and uninstall the packed release
```

Skills are in `orva/skills/`, agents in `orva/agents/`, the installer in `cli/`.

MIT, by [Hanzla Habib](https://github.com/hanzlahabib).
