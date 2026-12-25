'use strict';
/**
 * wave-merge.cjs — P1-06: deterministic git preflight, merge and cleanup for
 * parallel worker branches. Real git, argv only (no shell). Never auto-resolves
 * a conflict, never force-deletes: a branch or worktree is removed only after
 * `merge-base --is-ancestor` proves its commits are in HEAD. Every outcome is
 * recorded in the run ledger when one is given. Stdlib only.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('./run-ledger.cjs');

const PROTECTED = ['main', 'master', 'develop'];

function git(root, args, { allowFail = false, raw = false } = {}) {
  try { const o = execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }).toString(); return raw ? o : o.trim(); } catch (e) {
    if (allowFail) return null;
    const err = new L.LedgerError('GIT_FAILED', `git ${args[0]} failed: ${String(e.stderr || e.message).trim().slice(0, 200)}`);
    err.stdout = String(e.stdout || ''); throw err;
  }
}
const isRef = (root, ref) => git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { allowFail: true }) != null;
const record = (runDir, ev) => { if (runDir) L.appendEvent(runDir, ev); };

/** Dirty paths (ignoring rcode's own bookkeeping under .rcode/), HEAD, branch, stash refs. */
function preflight(root, { runDir } = {}) {
  const head = git(root, ['rev-parse', 'HEAD'], { allowFail: true });
  const branch = git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { allowFail: true });
  const porcelain = git(root, ['status', '--porcelain', '--untracked-files=normal'], { allowFail: true, raw: true }) || ''; // raw: a trim would eat the leading status space
  const dirty = porcelain.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((p) => !p.startsWith('.rcode/'));
  const stashes = (git(root, ['stash', 'list', '--format=%gd %H'], { allowFail: true }) || '').split('\n').filter(Boolean);
  const out = { head_sha: head, branch, dirty, clean: dirty.length === 0, stash_refs: stashes };
  record(runDir, { type: 'wave_merge', phase: 'preflight', head_sha: head, branch, dirty_count: dirty.length, stash_count: stashes.length });
  return out;
}

/**
 * Merge `branch` into the current branch. Refuses a dirty tree and protected targets.
 * `ownedFiles` (orchestrator-owned, e.g. STATE/ROADMAP) are restored to HEAD before the merge commit.
 */
function merge(root, branch, { message, ownedFiles = [], runDir, allowProtected = false } = {}) {
  const pre = preflight(root);
  const rec = (o) => { record(runDir, { type: 'wave_merge', phase: 'merge', branch, head_before: pre.head_sha, ...o }); return { branch, head_before: pre.head_sha, ...o }; };
  if (!pre.branch) return rec({ result: 'refused', reason: 'detached HEAD' });
  if (PROTECTED.includes(pre.branch) && !allowProtected) return rec({ result: 'refused', reason: `target ${pre.branch} is protected; merge into an integration branch` });
  if (!pre.clean) return rec({ result: 'refused', reason: 'working tree is dirty', dirty: pre.dirty.slice(0, 20) });
  if (!isRef(root, branch)) return rec({ result: 'refused', reason: `unknown branch ${branch}` });
  if (git(root, ['merge-base', '--is-ancestor', branch, 'HEAD'], { allowFail: true }) !== null) return rec({ result: 'already_merged', head_after: pre.head_sha });
  try {
    git(root, ['merge', '--no-ff', '--no-commit', branch]);
  } catch (e) {
    const conflicted = (git(root, ['diff', '--name-only', '--diff-filter=U'], { allowFail: true }) || '').split('\n').filter(Boolean);
    git(root, ['merge', '--abort'], { allowFail: true });
    // Both the target and the worker branch are left exactly as they were.
    return rec({ result: 'conflict', files: conflicted, head_after: git(root, ['rev-parse', 'HEAD']) });
  }
  for (const f of ownedFiles) git(root, ['checkout', 'HEAD', '--', f], { allowFail: true });
  git(root, ['commit', '-m', message || `chore: merge ${branch}`]); // normal hooks run; no --no-verify
  const after = git(root, ['rev-parse', 'HEAD']);
  const ancestor = git(root, ['merge-base', '--is-ancestor', branch, 'HEAD'], { allowFail: true }) !== null;
  return rec({ result: ancestor ? 'merged' : 'merged_unverified_ancestry', head_after: after, ancestry_proven: ancestor });
}

/** Remove a merged branch (and optionally its worktree). Denied unless ancestry is proven; never forces. */
function cleanup(root, branch, { worktree, runDir } = {}) {
  const proven = isRef(root, branch) && git(root, ['merge-base', '--is-ancestor', branch, 'HEAD'], { allowFail: true }) !== null;
  if (!proven) {
    record(runDir, { type: 'wave_merge', phase: 'cleanup', branch, result: 'denied', reason: 'branch is not an ancestor of HEAD' });
    return { removed: false, reason: 'branch is not an ancestor of HEAD (unmerged work would be lost); nothing removed' };
  }
  if (worktree) git(root, ['worktree', 'remove', worktree]); // no --force: refuses if the worktree has changes
  git(root, ['branch', '-d', branch]);
  record(runDir, { type: 'wave_merge', phase: 'cleanup', branch, result: 'removed', worktree: worktree ? path.basename(worktree) : null });
  return { removed: true };
}

module.exports = { preflight, merge, cleanup };
