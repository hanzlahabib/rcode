# Workflow: rcode-pause-work

<purpose>
Capture full project context and blocking constraints before pausing work. Creates `.rcode/HANDOFF.json` (structured machine-readable handoff) and `.rcode/.continue-here.md` (human-readable summary) for seamless context restoration on resume.
</purpose>


## Step 0 — Usage check

If `$ARGUMENTS` is empty or contains only `--help` or `-h`:

```
/rcode-pause-work <argument-here>
```

**Examples:**
```
/rcode-pause-work example 1
/rcode-pause-work example 2
```

STOP — do not proceed.

<available_tools>
- Bash — read git status, log, file listing
- Read — read state.json, current SPRINT.md
- AskUserQuestion — collect blocking notes and constraints
- Write — write HANDOFF.json and .continue-here.md
</available_tools>

## Step 1 — Load Project State

```bash
# Check rcode project exists
[ -d .rcode ] || (echo "❌ Not a rcode project" && exit 1)

# Load bounded state (OPT-02 — never cat the raw state file)
node .rcode/bin/rcode-tools.cjs state brief --full-history 2>/dev/null || echo "{}"
node .rcode/bin/rcode-tools.cjs state get current_phase current_plan current_sprint 2>/dev/null || echo "{}"

# Get git status
git status --short

# Get recent commits
git log -5 --oneline --no-decorate

# List current planning files
find .planning -type f -name "*.md" 2>/dev/null | sort || true
```

Extract from the brief / get slices:
- `current_phase` — active phase name
- `current_plan` / `current_sprint` — active plan index
- `phase_history` — compact list of all phases
- `executions` — completed executions (full-history)
- `open_blockers` — unresolved blockers
- `recent_decisions` — recent decisions (bounded)

## Step 2 — Read Active Plan (if any)

If `current_sprint > 0`:

```bash
# Find the active SPRINT.md
PLAN_FILE=$(find .planning/plans -name "SPRINT.md" -type f | head -1)
[ -f "$PLAN_FILE" ] && cat "$PLAN_FILE" || true
```

Extract from active SPRINT.md:
- Objective
- Task list
- Checkpoint status
- Any in-progress or blocked tasks

## Step 3 — Collect Blocking Constraints

```bash
CONFIG_MODE=$(node .rcode/bin/rcode-tools.cjs config-get mode 2>/dev/null || echo "guided")
```

**If `CONFIG_MODE == "yolo"`:** Set `blocking_constraints = ""` and skip to Step 4.

Otherwise ask user via AskUserQuestion:

```
Question:
Are there any blocking constraints, external dependencies, or critical notes
the next session should know about?

Examples:
  - Waiting for Figma designs (due Friday)
  - Auth service down, can't test login
  - Blocked on customer approval for Feature X
  - Database migration needs manual intervention on production

Leave blank if none.

Your answer:
```

Store response as `blocking_constraints` string.

## Step 4 — Analyze Uncommitted Work

```bash
GIT_STATUS=$(git status --short)
UNCOMMITTED_COUNT=$(echo "$GIT_STATUS" | wc -l)

# Categorize changes
MODIFIED=$(echo "$GIT_STATUS" | grep "^ M" | awk '{print $2}' | tr '\n' ', ')
ADDED=$(echo "$GIT_STATUS" | grep "^A " | awk '{print $2}' | tr '\n' ', ')
DELETED=$(echo "$GIT_STATUS" | grep "^ D" | awk '{print $2}' | tr '\n' ', ')
UNTRACKED=$(echo "$GIT_STATUS" | grep "^?" | awk '{print $2}' | tr '\n' ', ')
```

## Step 5 — Build HANDOFF.json

Write `.rcode/HANDOFF.json` with structured data, then run
`node .rcode/bin/rcode-tools.cjs session-handoff stamp` to add `project`, `branch` and `head_sha`
so `/rcode-resume-work` can reject a handoff from another branch:

```json
{
  "timestamp": "ISO-8601 timestamp",
  "project": "project name from state.json",
  "current_phase": "name of current phase or null",
  "current_sprint": "index of current plan or 0",
  "phases": [
    {
      "name": "phase name",
      "status": "not-started|in-progress|completed",
      "slug": "phase-slug"
    }
  ],
  "completed_tasks": [
    {
      "plan": "SPRINT.md filename",
      "task": "task description",
      "completed_at": "ISO-8601 timestamp"
    }
  ],
  "remaining_tasks": [
    {
      "plan": "SPRINT.md filename",
      "task": "task description",
      "status": "in-progress|blocked|pending"
    }
  ],
  "uncommitted_files": {
    "modified": ["file1", "file2"],
    "added": ["file3"],
    "deleted": ["file4"],
    "untracked": ["file5"]
  },
  "blocking_constraints": "user-provided notes",
  "notes": "auto-generated summary",
  "decisions": [
    {
      "summary": "decision text",
      "phase": "phase name",
      "date": "ISO-8601 timestamp"
    }
  ],
  "next_steps": [
    "Suggested action 1",
    "Suggested action 2"
  ]
}
```

## Step 6 — Write .continue-here.md

Write `.rcode/.continue-here.md` with human-readable summary:

```markdown
# Resume from: {timestamp}

## Project Status
- **Phase:** {current_phase or "Not started"}
- **Progress:** {X of Y phases completed}

## Current Work
{If current plan active:}
- **Plan:** {filename}
- **Objective:** {objective from SPRINT.md}
- **Status:** {in-progress|paused|blocked}

## Uncommitted Work
{If uncommitted_count > 0:}
```
Modified: {list}
Added: {list}
Deleted: {list}
Untracked: {list}
```
{Else:}
No uncommitted changes.

## Blocking Constraints
{blocking_constraints or "None"}

## Key Decisions
{list 3 most recent decisions}

## Next Steps
1. {suggested action 1}
2. {suggested action 2}
3. {suggested action 3}

---

To resume work, run:
\`\`\`bash
/rcode-resume-work
\`\`\`
```

## Step 7 — Print Summary

```
✓ Work paused successfully!

Handoff saved:
  - Machine-readable: .rcode/HANDOFF.json
  - Human-readable: .rcode/.continue-here.md
  - State snapshot: .rcode/state.json (updated)

Current phase: {current_phase or "Not started"}
Uncommitted changes: {count}

Blocking constraints:
  {blocking_constraints or "None"}

To resume work, run:

/rcode-resume-work
```

## Success Criteria

- [ ] `.rcode/HANDOFF.json` written with structured fields: `project`, `current_phase`, `blocking_constraints`, `uncommitted_files`, and `next_action`
- [ ] `.rcode/.continue-here.md` written as a human-readable summary with resume instructions
- [ ] Both files reflect the state of `.rcode/state.json` at the moment of pause (not a stale snapshot)
- [ ] User receives a clear resume command (e.g., `/rcode-resume-work`) and confirmation of what was saved

## On Error

If arguments are invalid, missing files, or subagent fails:
- Validate inputs match expected format
- Check that required files exist
- Retry with clearer arguments or report the specific error to the user


## Next Up

- `/rcode-resume-work` — restore context when returning to this project
