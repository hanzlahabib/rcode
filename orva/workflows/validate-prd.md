# Workflow: orva-validate-prd

<purpose>
Validate an existing PRD for completeness, consistency, and testability. Delegates to the orva-validate-prd skill.
</purpose>

## Execution

Locate and follow the installed skill:

```bash
find .orva/skills/actions -path "*orva-validate-prd/workflow.md" 2>/dev/null | head -1
```

Read and follow the workflow at that path. If the path is empty:

```
Skill not installed — run: npx orva install
```

## On Completion

/orva-new-milestone — build the roadmap from the validated PRD
/orva-edit-prd — fix validation findings
/orva-council — escalate ambiguous requirements to the council

## ▶ Next Up

- /orva-new-milestone
- /orva-edit-prd
- /orva-council {prd-question}

## Next Up

- `/orva-create-architecture` — design the architecture once the PRD is validated
- `/orva-edit-prd` — fix completeness gaps the validator flagged
