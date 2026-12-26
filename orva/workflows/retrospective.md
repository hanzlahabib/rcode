# Workflow: orva-retrospective

<purpose>
Run an epic retrospective and produce owned action items. Delegates to the orva-retrospective skill.
</purpose>

## Execution

Locate and follow the installed skill:

```bash
if [ -f .orva/skills/orva-retrospective/workflow.md ]; then
  printf '%s\n' ".orva/skills/orva-retrospective/workflow.md"
else
  find .orva/skills/actions -path "*orva-retrospective/workflow.md" 2>/dev/null | head -1
fi
```

Read and follow the workflow at that path. If the path is empty:

```
Skill not installed — run: npx orva install
```

## On Completion

/orva-correct-course — act on retrospective findings
/orva-plan {next} — plan the next phase with retro learnings applied
/orva-note — capture retro summary in project memory

## ▶ Next Up

- /orva-new-milestone
- /orva-progress
- /orva-complete-milestone

## Next Up

- `/orva-new-milestone` — start the next milestone with retrospective learnings
- `/orva-correct-course` — address action items surfaced by the retrospective
