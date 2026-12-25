# Workflow: orva-edit-prd

<purpose>
Update an existing PRD with revisions or clarifications. Delegates to the orva-edit-prd skill.
</purpose>

## Execution

Locate and follow the installed skill:

```bash
find .orva/skills/actions -path "*orva-edit-prd/workflow.md" 2>/dev/null | head -1
```

Read and follow the workflow at that path. If the path is empty:

```
Skill not installed — run: npx orva install
```

## On Completion

/orva-validate-prd — validate after edits
/orva-plan — re-plan phases from the updated PRD
/orva-create-prd — start fresh if edits are too extensive

## ▶ Next Up

- /orva-validate-prd
- /orva-new-milestone
- /orva-create-epics-and-stories

## Next Up

- `/orva-validate-prd` — validate the updated PRD for completeness
- `/orva-plan` — re-plan phases if scope changed
