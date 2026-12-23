# Contributing to Orva

Read [AGENTS.md](AGENTS.md) as well. Its rules apply to people and to AI agents.

## How it fits together

- A **skill** (`orva/skills/<name>/SKILL.md`) is a command such as `/orva-do`. The model reads it as instructions, either
  because the user typed the command or because the request matches the skill's description.
- An **agent** (`orva/agents/<name>.md`) is a subagent that a skill starts when a fresh context helps.
- The **installer** (`cli/`) copies both into `.claude/` or `.codex/`, records them in `.orva/install.json`, and cleans
  up after older versions.

The source files are not what your editor runs. To try a change, install it into a scratch project:

```bash
mkdir /tmp/try && cd /tmp/try && git init
node <repo>/cli/index.js install --project
```

## Changing a skill or agent

Every skill has five parts, and the tests check them:

1. Frontmatter with a `name`, a one-line quoted `description` that ends in "Not for: ...", and 5 to 12 `triggers`
2. `## Overview`
3. `## Workflow`
4. `## Output Format`
5. `## Examples`, with a happy path, an edge case and a negative

Names and descriptions are in context on every turn of every project, so together they are limited to 700 tokens. Keep
them short. Before adding a command, check whether an existing one could do the job. Update the README table when you
add, rename or remove one.

## Changing the installer

It moves and deletes files on other people's machines:

- Touch only paths it can prove are its own. Back up anything a user could have edited.
- Add a test for every new case. Tests run in a temporary home directory, never the real one.
- Leave `cli/lib/legacy-files.json` alone. It is a frozen record of what old releases shipped.

## Checks

```bash
node --test                      # the whole suite; nothing to install
bash scripts/dogfood-check.sh    # install and uninstall the packed release
```

CI runs both, on Node 18, 20, 22 and 24 and on Linux, macOS and Windows. The project has no dependencies, and the suite
fails if one is added.

## Never push automatically

AI agents and automation working on this repository must never push to any remote without explicit approval for that
push. If it is unclear whether a push is authorized, stop and ask. This also holds in autonomous modes. CI does not
commit or push either.

## Branches

Branch off `main` with a prefix that matches the change: `feat/`, `fix/`, `refactor/` or `docs/`. Rebase before opening
a pull request.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`. CI checks the PR title.

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `perf`, `revert`
- **Scopes:** `orva`, `skills`, `agents`, `cli`, `install`, `uninstall`, `update`, `doctor`, `docs`, `readme`,
  `changelog`, `planning`, `test`, `ci`, `github`, `release`, `package`, `security`, `meta`, `deps`
- **Subject:** lowercase first letter, imperative mood, no trailing period, under 72 characters
- No AI attribution, and no `--no-verify`
- Stage files by name, never `git add -A`

```
feat(skills): let orva-review take a commit range
fix(install): keep an edited agent when an IDE is dropped
```

The scope list is also in `.github/workflows/semantic.yaml`. Change both together.

## Pull requests

- Link the issue in the description (`Closes #N`). CI requires it.
- Fill in the template, and read through your own diff first.
- One topic per pull request. Do not mix a refactor with a feature.
- Squash and merge by default. No merge commits.

## Releasing

For the maintainer. Update `version` in `package.json` and add a `## vX.Y.Z` section to `CHANGELOG.md`, then push an
annotated `vX.Y.Z` tag. The release workflow runs the checks and creates the GitHub release. It does not publish to npm:
run `npm publish` yourself.

## Questions

Open an issue. Report security problems as described in [SECURITY.md](SECURITY.md).
