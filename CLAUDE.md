# CLAUDE.md

@AGENTS.md

The rules are in `AGENTS.md`, imported above. If the import did not load, read that file before doing anything. The ones
that matter most:

- Never run `git push` without the user's explicit approval for that specific push. Never force-push.
- Never add AI attribution to commits, PRs or files.
- Never use `--no-verify`. Fix what the hook reports.
- Stage specific files by name, never `git add -A` or `git add .`.
