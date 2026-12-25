# Workflow: orva-scaffold-project

<purpose>
Scaffold a new project from the official orva template repo, or initialize orva
in an existing project (brownfield mode). Delegates to the orva-scaffold-project skill.

Use `--here` (or say "scaffold here") to add orva to an existing directory without
cloning the template. Existing files are never modified in brownfield mode.
</purpose>

## Execution

Locate and follow the installed skill:

```bash
# Prefer installed copy; fall back to package source in this checkout
WF=$(find .orva/skills/actions -path "*orva-scaffold-project/workflow.md" 2>/dev/null | head -1)
if [ -z "$WF" ]; then
  WF=$(find orva/skills/actions -path "*orva-scaffold-project/workflow.md" 2>/dev/null | head -1)
fi
echo "$WF"
```

Read and follow the workflow at that path. If the path is empty:

```
Skill not installed — run: npx orva install
```

## On Completion

/orva-init — configure orva for the scaffolded project
/orva-new-project {name} — design the project with full facilitation
/orva-create-prd — write the product requirements document

## ▶ Next Up

- /orva-create-prd
- /orva-new-milestone
- /orva-do

## Next Up

- `/orva-init` — initialize orva in the scaffolded project
- `/orva-new-project` — complete project setup with requirements and roadmap
