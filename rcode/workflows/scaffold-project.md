# Workflow: rcode-scaffold-project

<purpose>
Scaffold a new project from the official rcode template repo, or initialize rcode
in an existing project (brownfield mode). Delegates to the rcode-scaffold-project skill.

Use `--here` (or say "scaffold here") to add rcode to an existing directory without
cloning the template. Existing files are never modified in brownfield mode.
</purpose>

## Execution

Locate and follow the installed skill:

```bash
# Prefer installed copy; fall back to package source in this checkout
WF=$(find .rcode/skills/actions -path "*rcode-scaffold-project/workflow.md" 2>/dev/null | head -1)
if [ -z "$WF" ]; then
  WF=$(find rcode/skills/actions -path "*rcode-scaffold-project/workflow.md" 2>/dev/null | head -1)
fi
echo "$WF"
```

Read and follow the workflow at that path. If the path is empty:

```
Skill not installed — run: npx @hanzlaa/rcode install
```

## On Completion

/rcode-init — configure rcode for the scaffolded project
/rcode-new-project {name} — design the project with full facilitation
/rcode-create-prd — write the product requirements document

## ▶ Next Up

- /rcode-create-prd
- /rcode-new-milestone
- /rcode-do

## Next Up

- `/rcode-init` — initialize rcode in the scaffolded project
- `/rcode-new-project` — complete project setup with requirements and roadmap
