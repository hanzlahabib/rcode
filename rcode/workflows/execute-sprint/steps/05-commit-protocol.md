<!-- execute-sprint step 05: precommit handling, task_commit, revert gate. -->

<precommit_failure_handling>
## Pre-commit Hook Failure Handling

Your commits may trigger pre-commit hooks. Auto-fix hooks handle themselves transparently — files get fixed and re-staged automatically.

**If running as a parallel executor agent (spawned by execute-phase):**
Use `--no-verify` on all commits. Pre-commit hooks cause build lock contention when multiple agents commit simultaneously (e.g., cargo lock fights in Rust projects). The orchestrator validates once after all agents complete.

**If running as the sole executor (sequential mode):**
If a commit is BLOCKED by a hook:

1. The `git commit` command fails with hook error output
2. Read the error — it tells you exactly which hook and what failed
3. Fix the issue (type error, lint violation, secret leak, etc.)
4. `git add` the fixed files
5. Retry the commit
6. Budget 1-2 retry cycles per commit
</precommit_failure_handling>

<task_commit>
## Task Commit Protocol

After each task (verification passed, done criteria met), commit immediately.

**Preflight — verify git repo exists:**
```bash
git rev-parse --git-dir
```
If this fails, stop and emit: `No git repository found. Run git init first, then re-run this workflow.`

**Preflight — protected-branch check (#1092):**
```bash
COMMIT_BRANCH=$(git branch --show-current 2>/dev/null)
BRANCHING_STRATEGY=$(node .rcode/bin/rcode-tools.cjs config-get git.branching_strategy 2>/dev/null)
```

If `COMMIT_BRANCH` is `main`, `master`, `develop`, or `v2-prototype` AND `BRANCHING_STRATEGY` is not `none` AND consent is absent from this context — consent is either the `Branch consent: --on-main` line the orchestrator forwards in the spawn prompt (see execute-waves.md dispatch) or the user typing `--on-main` this turn (inline sequential runs) — **STOP before staging anything** and emit:

```
⛔ Executor refuses to commit: on protected branch '{COMMIT_BRANCH}'.

The orchestrator's launch-time check does not reach this commit — executors
run in spawned contexts that never inherited it (#1092).

Fix path: run /rcode-execute from a feature branch, or pass --on-main to
/rcode-execute if committing directly to {COMMIT_BRANCH} is intended.
```

This mirrors `git-preflight.md`'s protected-branch condition and its
`branching_strategy: none` skip, but does NOT `@`-include the full contract
here: git-preflight's dirty-tree check would halt every `task_commit`, since
the working tree is intentionally dirty at commit time (the task's own changes
are what's being committed). Worktree-dispatched executors sit on their own
branch and pass naturally; only an ungated direct-on-main executor trips.

**1. Check:** `git status --short`

**2. Stage individually** (NEVER `git add .` or `git add -A`):
```bash
git add src/api/auth.ts
git add src/types/user.ts
```

**3. Commit type:**

| Type | When | Example |
|------|------|---------|
| `feat` | New functionality | feat(08-02): create user registration endpoint |
| `fix` | Bug fix | fix(08-02): correct email validation regex |
| `test` | Test-only (TDD RED) | test(08-02): add failing test for password hashing |
| `refactor` | No behavior change (TDD REFACTOR) | refactor(08-02): extract validation to helper |
| `perf` | Performance | perf(08-02): add database index |
| `docs` | Documentation | docs(08-02): add API docs |
| `style` | Formatting | style(08-02): format auth module |
| `chore` | Config/deps | chore(08-02): add bcrypt dependency |

**4. Format:** `{type}({phase}-{plan}): {description}` with bullet points for key changes.

<sub_repos_commit_flow>
**Sub-repos mode:** If `sub_repos` is configured (non-empty array from init context), use `commit-to-subrepo` instead of standard git commit. This routes files to their correct sub-repo based on path prefix.

```bash
node .rcode/bin/rcode-tools.cjs commit-to-subrepo "{type}({phase}-{plan}): {description}" --files file1 file2 ...
```

The command groups files by sub-repo prefix and commits atomically to each. Returns JSON: `{ committed: true, repos: { "backend": { hash: "abc", files: [...] }, ... } }`.

Record hashes from each repo in the response for SUMMARY tracking.

**If `sub_repos` is empty or not set:** Use standard git commit flow below.
</sub_repos_commit_flow>

**5. Record hash:**
```bash
TASK_COMMIT=$(git rev-parse --short HEAD)
TASK_COMMITS+=("Task ${TASK_NUM}: ${TASK_COMMIT}")
```

**5.5. Sync dashboard state (closes the manual/`--wave N` state-sync gap):**

The dashboard reads task status from `.rcode/state.json`'s `phases[].sprints[].stories[]`, not from SUMMARY.md or git. `state story move` only works on a story that's already registered — and the planner does not register stories into state.json when it writes SPRINT.md (see `#590` fallback in `scanner.js`). Without this step, a task that is fully committed and tested still shows "todo" on the dashboard until the ENTIRE phase's status flips to complete, which is silently wrong for any partial/single-wave run (`--wave N`, a manually re-run single plan, a checkpoint-interrupted resume).

Run this after every task's commit, not just at the end of the plan:

```bash
# Ensure the parent sprint is marked active (idempotent — no-op if already started)
node ".rcode/bin/rcode-tools.cjs" state sprint start --sprint "${SPRINT_ID}" >/dev/null 2>&1

# Try to move the story directly by its SPRINT.md task id first
MOVE_RESULT=$(node ".rcode/bin/rcode-tools.cjs" state story move --id "${TASK_ID}" --status done 2>&1)
if echo "$MOVE_RESULT" | grep -qi "not found"; then
  # Story was never registered (planner doesn't pre-register) — register it now.
  # state story add assigns ids in {sprint}.{N} sequence matching the order
  # tasks are added, which matches SPRINT.md's own <task id> numbering as
  # long as tasks are committed in the order they appear in the file.
  node ".rcode/bin/rcode-tools.cjs" state story add --sprint "${SPRINT_ID}" --title "${TASK_TITLE}" >/dev/null 2>&1
  node ".rcode/bin/rcode-tools.cjs" state story move --id "${TASK_ID}" --status done >/dev/null 2>&1
fi
```

Non-fatal: if either `rcode-tools.cjs` call fails for a reason other than "not found" (e.g. state.json corrupted), log a one-line warning and continue — dashboard staleness is not a reason to fail a task that verified and committed successfully.

When the whole plan finishes (all tasks done), mark the sprint complete too:
```bash
node ".rcode/bin/rcode-tools.cjs" state sprint complete --sprint "${SPRINT_ID}" >/dev/null 2>&1
```

**6. Check for untracked generated files:**
```bash
git status --short | grep '^??'
```
If new untracked files appeared after running scripts or tools, decide for each:
- **Commit it** — if it's a source file, config, or intentional artifact
- **Add to .gitignore** — if it's a generated/runtime output (build artifacts, `.env` files, cache files, compiled output)
- Do NOT leave generated files untracked

</task_commit>

<hook_revert_detection_gate>
## Post-Step Hook Revert Detection Gate

<!-- See also <post_step_revert_gate> below — catches a different revert shape (shrunk, not identical) -->

After each task that writes or edits files, run:
```bash
git diff --name-only HEAD
```
If a file that was supposed to be written by this step shows NO diff (i.e. git thinks it's clean), that file was reverted by a hook. STOP — do NOT mark the step done. Report:
```
⚠ Revert detected: <filename> was written by this step but shows no diff vs HEAD.
  Likely cause: a linter or pre-commit hook reverted the file.
  Action required: inspect the hook output in the last git commit attempt, fix the root cause, then re-run this task.
```
Do not proceed to the next task until all expected file changes survive the git diff check.
</hook_revert_detection_gate>

<post_step_revert_gate>
## Post-Step Revert Detection Gate

<!-- See also <hook_revert_detection_gate> above — catches a different revert shape (identical, not shrunk) -->

After committing each task, run a diff check to detect accidental reverts. This catches the class of bug where a task's implementation unknowingly undoes work from a previous task or wave.

**When to run:** After every `git commit` that records a task completion (not after TDD RED commits or style-only commits).

**Detection:**
```bash
# Compare current HEAD against the commit that started this plan execution
# PLAN_START_SHA is captured at plan execution start (before first task commit)
PLAN_START_SHA="${PLAN_START_SHA:-$(git rev-parse HEAD~${COMPLETED_TASK_COUNT:-1} 2>/dev/null || echo '')}"

if [[ -n "$PLAN_START_SHA" ]]; then
  REVERTED_FILES=$(git diff --name-only "${PLAN_START_SHA}"..HEAD | xargs -I{} sh -c \
    'git show '"$PLAN_START_SHA"':{} 2>/dev/null | diff - <(git show HEAD:{} 2>/dev/null) >/dev/null 2>&1 && echo {}' 2>/dev/null || true)
fi

# Simpler check: look for net-zero or net-negative line delta on committed source files
STAGED_SUMMARY=$(git diff --stat HEAD~1..HEAD 2>/dev/null | tail -1)
```

**Revert signal heuristics — flag for review if:**
1. A source file that was modified by a *previous* task (visible in `git log --oneline -10 -- <file>`) has FEWER lines now than at `PLAN_START_SHA`.
2. A function or class that was added in a prior task is no longer present in the file at `HEAD`.
3. `git diff --stat HEAD~1..HEAD` shows a large deletion count with no corresponding additions.

**On revert signal detected:**
```
⚠ Revert signal on task {N}: {file} appears to have fewer lines than at plan start.
  Plan start SHA: {PLAN_START_SHA}
  Current HEAD:   {current_hash}

Review with: git diff {PLAN_START_SHA}..HEAD -- {file}

Options:
  a) The reduction is intentional (refactor/simplification) — continue
  b) Work was accidentally overwritten — fix before proceeding
```

Pause and present this to the user. Do NOT auto-continue on a revert signal. If the user confirms it's intentional, continue. If it's an accidental revert, restore the lost work before committing the next task.

**Performance:** Skip this check on tasks with zero deletions (`git diff --stat HEAD~1..HEAD | grep -q ' 0 deletions'`) — deletions are the precursor to a revert; pure additions cannot revert prior work.
</post_step_revert_gate>
