# Workflow: orva-memory-init

<purpose>
Bootstrap the orva Memory Bank for a project. Copies templates from `orva/templates/memory/` into `.orva/memory/`, then asks 5 seed questions to populate context. Idempotent: re-running on an initialised project produces a gap report instead of overwriting.
</purpose>

Bootstraps the orva Memory Bank in the current project. Idempotent — re-running on an initialised project switches to a gap report instead of overwriting.

---

## Inputs

- **Project root** — current working directory; must contain a `.orva/` folder (created by `orva install`)
- **Templates source** — `.orva/templates/memory/` (copied from `orva/templates/memory/` on install)

## Preconditions

- `.orva/` exists (orva is installed in this project)
- `.orva/templates/memory/` exists (templates ship with orva)

## Halt conditions

- `.orva/` missing → ask user to run `npx orva install` first, then halt.
- `.orva/templates/memory/` missing → report bug, halt.
- User cancels at any question → leave `.orva/memory/` partially populated (whatever was seeded) and exit cleanly.

---

## Steps

### Step 1 — Detect existing Memory Bank

```bash
if [ -f ".orva/memory/INDEX.md" ]; then
  # Switch to gap-report mode
  exit_with_gap_report
fi
```

If `INDEX.md` exists:
- List every file under `.orva/memory/`
- For each, count non-template lines (lines that don't start with `<!--` or contain `_(...)_` placeholders)
- Print which files are empty / template-only and which are populated
- Suggest `/orva-memory-update` for surgical edits and exit

### Step 2 — Copy templates

```bash
mkdir -p .orva/memory
cp -R .orva/templates/memory/. .orva/memory/
```

Preserves the directory structure. Includes `.gitkeep` files in empty subdirs.

### Step 3 — Substitute placeholders

Replace in every `*.md` file under `.orva/memory/`:
- `{{PROJECT_NAME}}` → derived from `package.json` `name`, fallback to directory basename
- `{{INIT_DATE}}` → today's date in `YYYY-MM-DD` format

### Step 4 — Five init questions

Ask each via AskUserQuestion. Accept short answers; do not push for paragraphs.

**Q1.** What is the one-sentence project goal? *(saved to `milestones/current.md` → Goal)*

**Q2.** Primary stack — frontend / backend / database? *(parsed into `project/stack.md` Runtime table)*

**Q3.** What is the current milestone name? *(saved to `milestones/current.md` → Milestone Name; default `M1 — Initial`)*

**Q4.** Primary external stakeholder name and role? *(appended to `people/stakeholders.md`)*

**Q5.** Any known production issue you'd warn a new teammate about today? *(appended to `incidents/known-issues.md`; "none" is acceptable)*

### Step 5 — Update state.json

Add or update the `memory_bank` block in `.orva/state.json`:

```json
{
  "memory_bank": {
    "initialised_at": "<ISO datetime>",
    "version": 1
  }
}
```

### Step 6 — Print summary

Show:
- File tree of `.orva/memory/`
- Files seeded vs files still empty
- Suggested next command: `/orva-memory-distill`

---

## Post-conditions

- `.orva/memory/INDEX.md` exists with project name + date filled in
- 4–5 of the seeded files have user-supplied content
- `.orva/state.json` records initialisation
- The Diwan dashboard `/memory` route now renders content (Phase 3 dashboard work)

## Reversibility

Removing a botched init: `rm -rf .orva/memory/` and `git checkout -- .orva/state.json`. No external side effects.

## Next Up

- `/orva-memory-update` — populate the Memory Bank with project context
- `/orva-do` — continue with the Memory Bank now bootstrapped
