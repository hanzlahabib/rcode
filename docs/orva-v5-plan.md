# Orva v5: rewrite plan

The rewrite is on `main`; the finishing fixes are on `feat/nizam-rebrand-finish`. Not published to npm yet.

## Goal

A small tool for daily work: give `/orva-do` a task and get a verified result, with little fixed context cost.

## Done

- 7 skills and 4 agents under `orva/`, installer in `cli/`, commands renamed to `orva-*`.
- Package `orva`, CLI `orva`, version 5.0.0. 49 tests pass.

## Work items

| # | Work | Files | Done when | Status |
|---|------|-------|-----------|--------|
| 1 | Rewrite project rules for the new layout, keeping the push-approval, commit and safety rules | `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md` | No mention of the dashboard, old folders or removed checks | Done (`1829f736`) |
| 2 | Fix release and CI workflows | `.github/` | Every step refers to a file or script that exists | Done (`98cad26f`) |
| 3 | Remove the old v4 install and leftovers from this repo | `.rcode/`, `.claude/`, root docs and folders | `orva doctor` reports no leftovers here; user-authored files and `.planning/` kept | Done (`c115438e`) |
| 4 | Remaining old branding | README, `package.json` URLs excluded | "rcode" appears only in upgrade detection and migration history. Repository URLs stay until the GitHub repo is renamed | Done (`bb5a2c8e`) |
| 5 | Live trial of the prompts | temporary project, `install --project` | `/orva-plan`, `/orva-do` and `/orva-review` each run and do what they say | Followed by hand in test repos, defects fixed; not yet run in a live session |
| 6 | Independent review of the installer and upgrade path, since it moves and deletes files | `cli/`, `test/` | No proven way to lose a user's file; findings fixed with a test | Done, except Windows (`4749a6bb`, `24a48d00`, `7d99dce7`) |

Order: 1 to 4, then 5 and 6, then the full test suite and a packed-tarball install in a temporary HOME.

## Left to the owner

Push, merge, `npm publish`, deprecating `@hanzlaa/rcode`, renaming the GitHub repository, installing on the real system.
