# 11 - Concurrency and Worktrees

Scope: parallel agents, git worktrees, file ownership, shared files, destructive-op guards, disk. Prefix MEM (continues from 07). Repo untouched; experiments ran only on a copy of `.rcode/state.json` in the session scratchpad with `RCODE_PROJECT_ROOT` pointed at the copy.

## Core answer: are conflicts prevented by code or requested by prompts?

Almost entirely requested by prompts. Inventory of executable (code) concurrency controls in cli/, rcode/bin/, server/:

1. `state.json` write lock + tmp/rename (`rcode/bin/lib/state-io.cjs:185-241`) - flawed (MEM-13).
2. `plan check-wave-overlaps <phase>` (`rcode/bin/rcode-tools.cjs:2165-2227`) - static check on planner-declared `files_modified` (MEM-15).
3. `bash-guard` hook (`rcode/bin/rcode-hooks.cjs:336-451`) - blocks push/force/`--no-verify`/`reset --hard`/`clean -f`/unsafe `rm -rf` (MEM-19).
4. `rcode worktree link|check` (`cli/worktree.js:1-127`) + `doctor` check (`cli/doctor.js:235-250`) - repairs missing runtime dirs in a worktree (MEM-20).
5. `memlog append` and global decisions log use single-line `appendFileSync` (safe pattern; see 07 MEM-10).

Everything else - creating worktrees, base-commit verification, merging, cleanup, file ownership, commit serialisation, dirty-tree preservation - is bash snippets inside markdown executed by an LLM. No code in cli/, rcode/bin/ or server/ runs `git worktree add`, `git merge` of executor branches, or `git worktree remove` (grep `git worktree|worktree add|worktree remove` over those trees: only comments in `cli/worktree.js:8`, `rcode-hooks.cjs:31`, `scanner.js:749`, `memory-digest.cjs:9`). Worktree creation is delegated to the Claude Code runtime (`isolation="worktree"` in `Task()`, execute-waves.md:136).

## Findings

### MEM-13 state.json "lock" does not prevent lost updates: concurrent writers silently drop data
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/lib/state-io.cjs:185-241 (lock 217-230, write 232-239); callers do `readState()` then mutate then `writeState()` (e.g. state-decisions.cjs:99-111 `record-execution`, 172-186 `add-blocker`); cli/lib/memory-bank.cjs:197-206 bypasses the lock
- Evidence: the lock only wraps the final write, not the read-modify-write cycle, so two processes read the same base and the last rename wins. The lock acquire is check-then-create (`fs.existsSync(lockPath)` at 219, then `fs.writeFileSync(lockPath, pid)` at 233, not `wx`), so two writers can both pass. The tmp file name is fixed (`statePath + '.tmp'`, 234) so concurrent writers share one tmp path, and there is no `fsync` (compare `cli/lib/fsutil.cjs:32-63` which does `wx` + fsync + unique tmp but is not used here). Measured (copy of real state.json, 12 parallel `rcode-tools state add-blocker`): run1 2/12 persisted, run2 4/12 persisted plus one process crashed with `ENOENT ... open/rename state.json.tmp`, run3 2/12; 11-12 of 12 processes exited rc=0, i.e. silent loss. Sequential control: 12/12 persisted. File stayed valid JSON every time (rename is atomic) - loss, not corruption. A live-PID leftover lock makes writers fail after 50x50 ms (measured 2.7 s: `state.json locked too long`); stale lock of a dead PID is broken (state-io.cjs:222-225), and `execSync('sleep 0.05')` is used as backoff (227).
- Test evidence: none found for locking or concurrency (grep `locked too long|state.json.lock` in test/ = no hits; `test/rcode-tools-subcommands.test.cjs` only exercises single-process commands).
- Maturity / limitations: correct for one writer at a time, which is what "wave agents do not touch state; orchestrator does" assumes (execute-waves.md:141). The assumption is prose; any agent that calls `rcode-tools state ...` (record-execution, add-decision) from a parallel executor can lose writes.
- Architectural consequence: before any real multi-writer feature, make the whole read-modify-write a single critical section (`withState(fn)` holding a `wx` lockfile with PID+nonce, unique tmp name, fsync) or move run state to an append-only event log (see 12). This is the single most load-bearing fix for parallelism.
- Confidence: high (experiment reproduced 3x)

### MEM-14 Worktree lifecycle (create, base check, merge, remove) is prose executed by the model, on top of a Claude Code runtime feature
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute-waves.md:100-135 (sequential dispatch because of `.git/config.lock`), 162-183 (`worktree_branch_check`), 329-435 (merge + cleanup); rcode/workflows/execute.md:349-356 (`USE_WORKTREES` default true); rcode/references/git-integration.md:84-165; rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/{integration-branch,merge-strategy,composition-with-herdr}.md
- Evidence: external runtime (c) creates the worktree and `worktree-agent-*` branch; prose (a) tells the orchestrator to (i) dispatch one `Task()` per message to avoid `config.lock` races, (ii) have the agent verify `git merge-base HEAD $EXPECTED_BASE` and, if wrong, run `git rebase --onto ... || true` then `git reset --soft $EXPECTED_BASE`, (iii) loop over `worktree-agent-*` worktrees, `git merge --no-edit`, restore `.planning/STATE.md` and `ROADMAP.md` from a pre-merge snapshot, `git rm -f` "resurrected" files, `git commit --amend --no-edit`, `git worktree remove --force`, `git branch -D`. A merge conflict is handled by `echo "resolve manually"; continue`, leaving the worktree and branch in place and the loop moving on.
- Test evidence: none found for the bash logic (test/hook-supersede.test.cjs only covers hook command wiring inside a worktree).
- Maturity / limitations: only the orchestrator-owned files named in the snippet are protected (`.planning/STATE.md`, `ROADMAP.md`). `.rcode/state.json` is git-tracked by design (rcode/bin/lib/gitignore.cjs:83), so each worktree has its own copy and any state writes in a worktree conflict or are lost on merge; this is not covered by the snapshot/restore. `git branch -D` and `worktree remove --force` after a conflict-free merge are unguarded (MEM-19). Default is parallel-in-worktrees (`USE_WORKTREES:-true`).
- Architectural consequence: correctness of parallel execution rests on model compliance with ~100 lines of bash. A small `rcode-tools wave merge <branch>` subcommand (merge, restore orchestrator files, abort-on-conflict leaving a marker in durable state) would make this testable.
- Confidence: high

### MEM-15 File ownership: declared (not observed), exact-match, planner-time only
- Classification: Partially implemented
- Path(s): rcode/bin/rcode-tools.cjs:2165-2227 (`check-wave-overlaps`); rcode/workflows/execute-waves.md:20-55 (same check as LLM pseudocode, serialises the wave on overlap); rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/wave-design.md:17-21 (`SHARED.md` claims, append-only)
- Evidence: conflict = two plans in the same wave sharing an identical string in frontmatter `files_modified`, unless the later plan has `sequential: true`. No glob/directory containment, no check that an agent actually stayed inside its declared files, no claim registry in code. The herdr `SHARED.md` claim file is a prompt convention ("agents only append") and "if an agent finds its target area already claimed, it stops" is model behaviour. test: `workflows-state-gating.test.cjs:59` only regex-checks that a workflow mentions overlap detection.
- Test evidence: test/workflows-state-gating.test.cjs (presence of the concept in workflow text); no unit test of `cmdPlanCheckWaveOverlaps` found.
- Maturity / limitations: protects against planner mistakes, not against agent drift. Post-hoc enforcement option is cheap: `git diff --name-only $EXPECTED_BASE..HEAD` per worktree versus `files_modified`, fail the merge on out-of-scope files. Not implemented.
- Architectural consequence: ownership is advisory. Add a merge-time scope check in code.
- Confidence: high

### MEM-16 Parallel commit "lock" uses a worktree-relative path, so it cannot serialise agents in different worktrees
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute-waves.md:185-215 (`LOCK_DIR=".rcode/.commit-lock"`, `mkdir` spinlock, 60 s wait, 300 s stale-break)
- Evidence: the snippet uses a relative `.rcode/.commit-lock`. Each worktree has its own working directory and `.rcode/` (tracked files are checked out per worktree; `cli/worktree.js:25-35` symlinks only the runtime subdirs, not `.rcode/` itself). So agents in separate worktrees mkdir different directories and never contend. It only helps agents sharing one checkout, where worktree mode is off and execution is sequential anyway (execute-waves.md:293). `git` itself serialises on each worktree's `index.lock`. The lock directory is also not in the managed gitignore block (gitignore.cjs:72 lists only `state.json.lock`).
- Test evidence: none found. (Reasoning from paths; not executed.)
- Maturity / limitations: intent (avoid concurrent pre-commit hook runs) is reasonable; mechanism is ineffective in the mode it targets. Stale-lock break by directory mtime can break a lock held by a live slow hook (300 s).
- Architectural consequence: either use an absolute path under the git common dir (`git rev-parse --git-common-dir`) or drop the lock.
- Confidence: medium (inference; no runtime reproduction)

### MEM-17 Shared lockfiles, migrations, generated files: no handling
- Classification: Not implemented
- Path(s): grep `package-lock|pnpm-lock|migration|lockfile` in rcode/workflows/execute*.md and the herdr rules: only `wave-design.md:45` table row ("Has Prisma schema change | OK with migration | Not OK without migration") and the installer-side lockfile verification (unrelated)
- Evidence: no rule that lockfiles/migration directories/generated snapshots are single-owner, no post-merge regeneration step, no sequential migration numbering. Conflicts on `pnpm-lock.yaml` or migration timestamps surface as ordinary merge conflicts in the prose merge loop (MEM-14).
- Test evidence: none found.
- Maturity / limitations: relies on `files_modified` overlap (MEM-15) if the planner lists the lockfile at all.
- Architectural consequence: add a "serialised resources" list (lockfiles, migrations dir, schema files) to config that forces `sequential` and post-merge regeneration.
- Confidence: high

### MEM-18 Dirty-tree preservation: pre-flight is prose; code paths that rewrite history or stash exist in prompts
- Classification: Documentation or prompt only
- Path(s): rcode/workflows/execute.md:87-90 (clean-enough check on `git status --porcelain`); rcode/workflows/undo.md:294 (abort on dirty); execute-waves.md:174-176 (`git rebase --onto ... || true`, `git reset --soft`), 323-327 (`git diff --cached --quiet || git stash` then pre-commit run, never popped); rcode/references/no-unauthorized-git-ops.md:15-37 (stash push allowed, drop/clear not)
- Evidence: no executable check refuses to start a wave on a dirty tree; `rcode-tools` has no `git status` preflight (grep `status --porcelain` in rcode-tools.cjs/hooks: only comments about dirty files in `stop-verify`). The post-wave hook step stashes and does not restore, which can hide the user's uncommitted work behind a stash entry without any note in durable state. The `reset --soft` repair in `worktree_branch_check` runs inside the agent's own worktree so it cannot touch the user's tree, but it discards the agent's base alignment silently.
- Test evidence: none found.
- Maturity / limitations: this repo itself is dirty at audit time (11 modified/untracked paths), which is the normal state for the maintainer; the framework gives no code-level protection to it.
- Architectural consequence: add `rcode-tools git preflight` (clean/dirty list + base SHA recorded in durable state) and have execute call it; record any stash ref in state.
- Confidence: high

### MEM-19 Destructive-op guard exists in code but is regex-based, partial, and contradicted by shipped prompts
- Classification: Implemented but insufficiently tested
- Path(s): rcode/bin/rcode-hooks.cjs:336-451 (bash-guard), 1253-1256 (`NEVER_BREAK` keeps it from being auto-disabled); rcode/skills/actions/4-implementation/rcode-herdr-orchestration/rules/merge-strategy.md:25, 104, 138 (`git reset --hard HEAD~1`); execute-waves.md:404-405 (`worktree remove --force`, `branch -D`); audit-worktrees.md:126-134
- Evidence: guard blocks (exit 2) `git push` without `RCODE_PUSH_OK=1` prefix, force/`+refspec` pushes, `--no-verify`, `git reset --hard`, `git clean -f*`, `rm -rf` outside an allowlist. Not covered: `git branch -D`, `git worktree remove --force`, `git checkout -- .`, `git restore`, `git stash drop/clear`, `git rebase`, `git merge`. The guard's own header says "best-effort, NOT a security boundary" (rcode-hooks.cjs:~331). Contradiction: three places in merge-strategy.md instruct `git reset --hard HEAD~1` as the standard regression rollback, which the guard blocks, so the orchestrator either stalls waiting for the human or finds a bypass.
- Test evidence: test/bash-guard-hook.test.cjs.
- Maturity / limitations: it is a hook, so it exists only where the host supports Claude-Code-style hooks (c); other IDE targets get prompt-only rules (`no-unauthorized-git-ops.md`).
- Architectural consequence: acceptable guardrail, wrong layer for correctness. Add `git branch -D`/`worktree remove --force` to a "needs-proof-of-merge" check (`merge-base --is-ancestor`) in code; fix the reset contradiction (use `git revert` or a recorded pre-merge SHA with `git merge --abort`).
- Confidence: high

### MEM-20 Worktree repair and orphan audit: small code piece plus prose audit; no tests; branch hygiene is manual
- Classification: Implemented but insufficiently tested
- Path(s): cli/worktree.js:25-112; cli/doctor.js:235-250; rcode/workflows/audit-worktrees.md:5-181
- Evidence: `worktree link` symlinks (junction) or copies missing gitignored runtime dirs from the main checkout (`RUNTIME_DIRS` list, worktree.js:25-35), touching nothing else; `doctor` reports missing dirs. `audit-worktrees` classifies `worktree-agent-*` branches SAFE/STALE/UNMERGED using `git branch --merged`, requires explicit user confirmation before deleting, otherwise tags `merged/<branch>`. State on this repo: 0 `worktree-agent-*` branches, 82 local branches, 0 `merged/*` tags, `.claude/worktrees/` empty, `git worktree list` shows only the main checkout, so no orphan problem is currently observable here; the herdr merge-strategy.md:73-80 cites 126 unaccounted campaign branches in Aug 2026 as the reason for the tag convention.
- Test evidence: none found for cli/worktree.js (grep `worktree` in test/ hits only hook-supersede.test.cjs).
- Maturity / limitations: if `symlinkSync` is used the worktree follows the main checkout's rcode version (intended); the symlink target is the main checkout, so removing/reinstalling there changes every worktree at once.
- Architectural consequence: fine as a repair tool; the orphan audit should be a CLI command with `--dry-run` rather than a prompt.
- Confidence: high

### MEM-21 Disk usage of worktrees: not addressed in code or prompts
- Classification: Not implemented
- Path(s): none (grep `disk|du -` in execute-waves.md and herdr rules: no hits except an unrelated `exist on disk`); `cli/worktree.js` symlinks rather than copies runtime dirs (saves space for rcode runtime only)
- Evidence: this checkout has no `node_modules` (`ls node_modules` fails), `.git` is 30 MB (pack 13.7 MiB), working tree ~26 MB excluding `.git`, so a representative worktree here costs ~26 MB; a consumer app with `node_modules` would multiply by agent count and nothing warns (the maintainer's own directive says disk is tight and forbids `node_modules` in worktrees; that policy is not encoded in rcode). Concurrency cap: none in code; `wave` parallelism = number of plans in the wave. (Auto-memory note in MEMORY.md records OOM at 20 concurrent panes.)
- Test evidence: none found.
- Maturity / limitations: could not measure a representative `node_modules` (absent), so no number given for dependency-heavy projects.
- Architectural consequence: add `max_parallel` and a pre-spawn free-space check; document pnpm store sharing.
- Confidence: medium

## Prevented by code vs requested by prompt (quick table)

| Hazard | Code | Prompt only |
|---|---|---|
| Two writers to state.json | lock + atomic rename (lossy, MEM-13) | "orchestrator owns state" |
| Plans in a wave touching same file | `check-wave-overlaps` (declared files) | serialise the wave |
| Agent edits outside its files | none | none |
| Parallel `git worktree add` race | none | one Task() per message |
| Wrong worktree base commit | none | `worktree_branch_check` |
| Merge of executor branches | none | merge loop + restore STATE/ROADMAP |
| Parallel commit serialisation | none | `.rcode/.commit-lock` (ineffective across worktrees) |
| Force push / `--no-verify` / reset --hard / clean -f | bash-guard | AGENTS.md |
| Delete unmerged branch / worktree | none | audit-worktrees confirmation |
| Dirty tree at start | none | execute.md preflight |
| Shared lockfile/migrations | none | none |

## Unknowns
- Behaviour of Claude Code's `isolation="worktree"` on the installed version (branch naming, base commit, cleanup on agent crash) - external runtime, not inspected.
- Whether consumer repos' hook installs include `bash-guard` for every IDE target (cli/lib/install-hooks.cjs not audited in depth).
- Whether any real executor writes `.rcode/state.json` from inside a worktree (execute-sprint.md `record-execution` calls not traced end to end).
- Disk cost with realistic `node_modules`.
