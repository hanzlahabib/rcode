# Workflow: orva-create-architecture

<purpose>
Write an Architecture Decision Record (ADR) or system design document. Delegates to the orva-create-architecture skill.
</purpose>

## Execution

Locate and follow the installed skill:

```bash
if [ -f .orva/skills/orva-create-architecture/workflow.md ]; then
  printf '%s\n' ".orva/skills/orva-create-architecture/workflow.md"
else
  find .orva/skills/actions -path "*orva-create-architecture/workflow.md" 2>/dev/null | head -1
fi
```

Read and follow the workflow at that path. If the path is empty:

```
Skill not installed — run: npx orva install
```

## On Completion

/orva-plan — plan implementation phases from the architecture
/orva-council — review the architecture with the full council
/orva-discuss — discuss architectural tradeoffs

## ▶ Next Up

- /orva-plan {phase}
- /orva-council {architecture-question}
- /orva-create-prd

## Next Up

- `/orva-validate-prd` — validate the PRD before designing the system
- `/orva-plan` — plan implementation once the architecture is approved
