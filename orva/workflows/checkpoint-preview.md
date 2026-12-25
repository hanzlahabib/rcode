# Workflow: orva-checkpoint-preview

<purpose>
Human-in-the-loop change review. Make sense of a diff, focus attention where it matters, and walk through testing. Delegates to the orva-checkpoint-preview skill for the full review protocol.
</purpose>

Read and follow the `orva-checkpoint-preview` skill (`.claude/skills/orva-checkpoint-preview/SKILL.md`). It ships with the same bundle as this command, so the workflow is only reachable when the file exists.

## Next Up

- `/orva-verify-work` — run UAT after approving the diff
- `/orva-ship` — ship if the review passed and UAT is green
