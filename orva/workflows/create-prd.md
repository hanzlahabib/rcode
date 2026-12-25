# Workflow: orva-create-prd

<purpose>
Create a Product Requirements Document from scratch through guided facilitation. Delegates to the orva-create-prd skill.
</purpose>

## Execution

Locate and follow the installed skill:

```bash
if [ -f .orva/skills/orva-create-prd/workflow.md ]; then
  printf '%s\n' ".orva/skills/orva-create-prd/workflow.md"
else
  find .orva/skills/actions -path "*orva-create-prd/workflow.md" 2>/dev/null | head -1
fi
```

Read and follow the workflow at that path. If the path is empty:

```
Skill not installed — run: npx orva install
```

## On Completion

/orva-validate-prd — validate the PRD for completeness
/orva-new-milestone — build the milestone roadmap from the PRD
/orva-edit-prd — revise the PRD

## Next Up

- `/orva-validate-prd` — validate the new PRD for completeness and testability
- `/orva-create-architecture` — design the system architecture once the PRD is approved
