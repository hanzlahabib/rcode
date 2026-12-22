# Moving to version 5

Version 5 is a rewrite around the few parts that were used. It keeps 7 commands and 4 agents, and removes the rest.

## Upgrade

```bash
npx nizamify install            # home directory
npx nizamify install --project  # in each project that had its own install and should keep one
npx nizamify uninstall --project  # or: remove an old project install and use the home one
```

`npx nizamify doctor`, run inside a project, tells you whether that project still has old files.

Old files are moved to `.rcode/backup/<time>/`; delete that directory when you no longer need it. Files you wrote
yourself stay where they are. So do `.planning/` and the project notes in `.rcode/` (`state.json`, `config.yaml`,
`memory/` and similar). Version 5 does not use those `.rcode/` notes, so you can delete them.

The upgrade also removes the sections that older versions added to `CLAUDE.md`, `AGENTS.md`, `.gitignore`, git hooks
and `settings.json`. **This includes the pre-push approval hook and the guard hooks.** If you relied on them to stop an
agent from pushing, add a permission rule in Claude Code.

Not detected: version 3 skills installed without an `rcode-` or `rihal-` prefix, because they cannot be told apart from
your own. Delete those by hand.

## What replaces what

| Before | Now |
|---|---|
| `/rcode-do` as a picker that asked which command to run | `/rcode-do` does the work |
| quick, debug, dev-story, next, autonomous | `/rcode-do` |
| add-phase, discuss-phase, sprint-planning, create-prd, create-story, new-project, roadmaps and milestones | `/rcode-plan` |
| execute-sprint, execute-milestone, resume-work | `/rcode-execute` |
| code-review, verify-phase, verify-work, audit, karpathy-audit, secure-phase | `/rcode-review` |
| market-research, domain-research, technical-research, research-phase | `/rcode-research` |
| progress, sprint-status, stats, list-plans | `/rcode-status` |
| sprint-checker, code-reviewer and verifier agents | reviewer agent |
| security-adversary and security-auditor agents | security agent |

`/rcode-execute` can still work through an old `SPRINT.md` file.

## Removed with no replacement

- The dashboard, the `rcode-tools`, `rcode-hooks` and MCP programs, and all hooks
- The persona agents, council, digests, and team roster
- The Memory Bank, brain, state tracking, modules, profiles, purposes and tiers
- GitHub sync, workspaces, workstreams, notes, seeds, todos and session reports
- The SEO, brand, PRFAQ, elicitation and other single-topic skills
- Installing for Cursor, Windsurf, Gemini and Antigravity. Old files for them are still cleaned up. The Claude Code
  extension for VS Code uses the Claude install.
- The automatic install after `npm install -g`. Run `rcode install` yourself.
- CLI commands other than `install`, `update`, `uninstall` and `doctor`

To get something back, it is in git history before version 5.
