# Workflow: rcode-memory-update

<purpose>
Append-only surgical update to a single Memory Bank file. Adds a decision, known issue, stakeholder note, or milestone update from current conversation context. Never rewrites, never deletes — pure append.
</purpose>

Append-only surgical update to a single Memory Bank file. Never rewrites, never deletes.

---

## Inputs

- **content** — the thing to remember, in plain English
- **target** (optional) — explicit file path; if omitted, auto-detected from content

## Preconditions

- `.rcode/memory/` exists (run `/rcode-memory-init` first)

## Halt conditions

- `.rcode/memory/` missing → instruct user to init first
- User asks to *change* (not append) an existing entry → refuse, redirect to direct file edit
- Detected target file does not exist → report and halt (don't create new files in this workflow)

---

## Steps

### Step 1 — Auto-detect target

Match keywords in the user's content against this routing table:

| Signal | Target |
|---|---|
| "decision", "we chose", "ADR", "decided" | `project/decisions.md` |
| "bug", "issue", "broken", "workaround" | `incidents/known-issues.md` |
| "stakeholder", "client", "contact", "rep" | `people/stakeholders.md` |
| "milestone", "sprint", "phase", "blocker" | `milestones/current.md` |
| "stack", "framework", "library", "switched to" | `project/stack.md` |
| "term", "glossary", "what does X mean" | `project/glossary.md` |
| "team", "who owns", "engineer", "responsibility" | `people/team.md` |
| "change record", "deployment", "rollback" | `change-records/` (creates new file) |

If ambiguous, ask the user to pick from the top 2 candidates.

### Step 2 — Confirm with user

Show:
- Target file path
- Proposed entry, formatted to match the file's existing entry style
- A "Apply / cancel / edit format" choice

### Step 3 — Append (must use secret-scanned write path)

**Do not Write/Edit `.rcode/memory/**` directly.** Every persist goes through the P4-06 write path so secrets are redacted before disk:

```bash
# Append a prepared entry (include leading newlines / markers in --text as needed):
node .rcode/bin/rcode-tools.cjs memory append --file <rel-under-memory> --text "<entry>"

# Full-file replace (milestones field rewrite, change-record create):
node .rcode/bin/rcode-tools.cjs memory write --file <rel-under-memory> --stdin <<'EOF'
...full file contents...
EOF
```

For appendable files (`decisions.md`, `known-issues.md`, `stakeholders.md`, `team.md`, `glossary.md`):
- Build the entry text, then `memory append` (or read → splice above the `<!-- Append new entries above this line -->` marker → `memory write` of the full file)
- Never bypass with a raw editor Write

For `milestones/current.md`:
- Allow only field-level updates (Goal, Active phase, Blockers, Recent decisions)
- Read, replace the field's value, then `memory write` the full file

For `change-records/`:
- Create a new file `YYYYMMDD-NNN.md` where `NNN` is the next sequence number via `memory write --file change-records/YYYYMMDD-NNN.md`
- Use the change-record template format

### Step 4 — Stamp and verify

- Add `YYYY-MM-DD` date (today, ISO format) to every appended entry
- Print a diff preview (last 20 lines of the file) so the user can confirm the change landed

### Step 5 — Suggest distillate refresh

If the change was to `project/`, `milestones/current.md`, or `incidents/`, suggest `/rcode-memory-distill` to refresh distillates. Optional, not enforced.

---

## Post-conditions

- Exactly one file changed (or one new change-record file created)
- File still parses as valid markdown
- No content removed

## Reversibility

`git diff .rcode/memory/` shows exactly one append — easy to revert with `git checkout`.

## Next Up

- `/rcode-memory-distill` — regenerate distillates to reflect the update
- `/rcode-do` — continue working with the updated memory
