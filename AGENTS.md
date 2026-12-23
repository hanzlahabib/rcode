# AGENTS.md: rules for AI agents working on this repo

Claude Code, Codex and compatible tools load this file at the start of every session. `CLAUDE.md` imports it, so the
rules live here only. They are **not negotiable**.

## Never push without explicit human approval

The most important rule.

- **Never run `git push`** unless the user says "push", "push it", "push to origin" or similar for that specific push.
- **Never `git push --force`**. Only the user types that.
- **Never push in the background**, in a loop, in an autonomous mode, or as part of a larger task, even if an earlier
  push in the session was approved. Every push needs fresh approval.
- **Never set up CI, hooks or scripts that push.** Commits are fine. Pushes need a human hand.
- **If you are not sure a push is authorized, stop and ask.** "Keep going" and "don't stop until done" cover local
  commits only.

The same goes for `npm publish`, and for creating or pushing release tags.

## Commits

- Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`. The types and scopes are
  listed in [CONTRIBUTING.md](CONTRIBUTING.md#commit-messages).
- Subject: lowercase first letter, imperative mood, no trailing period, under 72 characters.
- **Never add AI attribution** to a commit, PR or file. No "Generated with Claude Code", no "Co-Authored-By: Claude".
- **Never use `--no-verify`.** If a hook fails, fix the cause.
- **Stage specific files** with `git add <files>`. Never use `git add -A` or `git add .` without first reading what it
  would stage.

## Layout

| Path | What it is |
|---|---|
| `orva/skills/<name>/SKILL.md` | The commands |
| `orva/agents/<name>.md` | The subagents |
| `cli/` | The installer: `index.js`, `doctor.js`, `lib/` |
| `cli/lib/legacy-files.json` | Frozen list of files that old releases shipped. Upgrades depend on it; do not edit it. |
| `test/` | `node:test` suite, no dependencies |
| `.planning/` | Plans and history. Do not delete. |

## Changing files

- Read the actual files before proposing or making a change. Never assume that a function, file or command exists: check.
  If something that should exist is missing, report it.
- Do exactly what was asked. No extra features, speculative abstractions or nearby refactors.
- Refactor in steps and keep the existing patterns. Keep files under 1000 lines.
- No dependencies, runtime or development. Ask before adding one.
- The installer moves and deletes files on users' machines. It may touch only paths it can prove are its own, and it
  backs up anything a user could have edited. A change to `cli/` needs a test.
- A skill or agent change must keep the test suite green. It checks the five required parts, the token limit, and that
  every name and link resolves. Update the README table when you add, rename or remove a command or agent.

## Testing

```bash
node --test                      # always
bash scripts/dogfood-check.sh    # when cli/, package.json or the set of shipped files changed
```

Never test by installing into the real home directory. Use a temporary `HOME`, or `install --project` in a temporary
directory.

## Communication

- Report progress honestly. Do not call work done if it is not, and say when a check failed or was not run.
- Flag blockers at once.
- When unsure about a destructive action, ask.

## Stop and reconsider

- About to run `git push` or `npm publish`: is it authorized for **this** push?
- About to delete files, or add a dependency: ask first.
- About to change `.github/workflows/`: explain what will change first.
- About to edit `AGENTS.md`, `CLAUDE.md` or `CONTRIBUTING.md`: these are the rules themselves. Ask first.

If the user explicitly overrides a rule, that applies to that one action only.
