# Workflow: rcode-stats

<purpose>
Read .rcode/state.json and display project statistics: phases, plans, council sessions, decisions, blockers, timeline, and git stats.
</purpose>


## Step 0 — Usage check

If `$ARGUMENTS` is empty or contains only `--help` or `-h`:

```
/rcode-stats <argument-here>
```

**Examples:**
```
/rcode-stats example 1
/rcode-stats example 2
```

STOP — do not proceed.

## Step 1 — Load state

Load a bounded projection (OPT-02 — never `cat` the raw state file):

```bash
STATE=$(node .rcode/bin/rcode-tools.cjs state brief --full-history 2>/dev/null || echo '{}')
META=$(node .rcode/bin/rcode-tools.cjs state get created last_session project current_plan 2>/dev/null || echo '{}')
```

Parse both as JSON. If `$STATE` is empty/`{}` and has no `phase_history`, print:
```
ℹ️ No rcode state found in this project yet.
Run /rcode-help to get started.
```
Exit.

## Step 2 — Compute statistics

From `$STATE` (digest) + `$META` (dot-path slice), extract:

- **phases**: `$STATE.phase_history.length` (total)
- **active_phases**: count of `phase_history` entries with status = "active" or "in_progress"
- **plans_completed**: `$META.current_plan` (number completed in current phase)
- **council_sessions**: `$STATE.council_sessions.length` (full-history only)
- **chains_run**: `$STATE.executions.length` (full-history only)
- **decisions**: `$STATE.recent_decisions.length` (bounded — last 10)
- **blockers_open**: `$STATE.open_blockers.length`
- **blockers_resolved**: not in brief — report as "n/a (use state get blockers for full)"
- **last_3_decisions**: last 3 of `$STATE.recent_decisions` (summary field)
- **timeline_start**: `$META.created`
- **timeline_end**: `$META.last_session`

## Step 3 — Compute timeline duration

Calculate human-readable duration from timeline_start to timeline_end:
- If more than 30 days: show "N months"
- If 1-30 days: show "N days"
- If less than 1 day: show "hours"
- If null/missing: show "never started"

## Step 4 — Compute git stats (if .git exists)

If `.git/` directory exists, run:

```bash
git log --oneline --pretty=format:'%s' -- .rcode rcode/ | wc -l
git log --oneline --pretty=format:'%s' -- .rcode rcode/ | head -5
```

Extract:
- **rcode_commits**: count of commits on .rcode or rcode paths
- **recent_commits**: last 5 commit messages

If `.git/` does not exist, set `rcode_commits` = 0 and omit recent_commits from output.

## Step 5 — Format and print output

Print a human-readable stats block:

```
📊 rcode-stats — Project Timeline

Project: $PROJECT_NAME
Created: $TIMELINE_START
Updated: $TIMELINE_END
Duration: $DURATION

Phases
  Total: N
  Active: N
  Example: [01] Initial Setup, [02] API Development, [02.1] Urgent Fix

Plans
  Completed: N
  Example: [01.01] Schema setup, [01.02] Seed data

Council
  Sessions: N
  Decisions: N (last 3: "...", "...", "...")

Chains
  Executions: N

Blockers
  Open: N
  Resolved: N

Git Activity (rcode-related)
  Commits: N
  Recent:
    - [01.02] message-1
    - [02.01] message-2
    - [02.1] message-3
```

**ID Format Notes:**
- Phases display as `[NN]` (e.g., `[01]`, `[02]`)
- Decimal phases display as `[NN.M]` (e.g., `[02.1]`)
- Plans display as `[NN.MM]` (e.g., `[01.02]`)
- Include IDs in examples and recent commit references where available

If any counts are 0, still show them (e.g., "Phases: 0").

## Success Criteria

- [ ] `.rcode/state.json` read successfully (empty object used gracefully when file is missing)
- [ ] Phase count, plan count, council session count, decision count, and blocker count extracted and displayed
- [ ] Timeline start date (from `state.created`) and elapsed time shown
- [ ] Git stats displayed: total rcode commits count and last 5 commit messages
- [ ] All stats presented in a single formatted output block — no fields silently omitted (zero values shown as `0`)

## On Error

If arguments are invalid, missing files, or subagent fails:
- Validate inputs match expected format
- Check that required files exist
- Retry with clearer arguments or report the specific error to the user


## Next Up

- `/rcode-status` — get full project dashboard with phase and plan details
- `/rcode-do` — continue working informed by the stats
