'use strict';
/**
 * push-approval.cjs — P0-04: a push is authorized by an approval file bound to
 * repo + branch + HEAD sha + expiry + nonce, created by the human
 * (`rcode-hooks approve-push`), checked by the bash-guard hook and consumed
 * by the git pre-push hook. Replaces the self-typable `RCODE_PUSH_OK=1`.
 *
 * Honest limit: the file lives in the user's own directory, so any process
 * running as that user can write one. This stops accidental and prompt-driven
 * pushes and binds consent to an exact commit; it is not tamper-proof.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const MAX_MINUTES = 60;
const DEFAULT_MINUTES = 10;

function git(cwd, args) {
  try { return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; }
}
const approvalPath = (root) => path.join(root, '.rcode', 'approvals', 'push.json');

function repoRoot(cwd) {
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  return top ? fs.realpathSync(top) : null;
}

function create(cwd, { minutes = DEFAULT_MINUTES, now = Date.now() } = {}) {
  const root = repoRoot(cwd);
  if (!root) throw new Error('not a git repository');
  const branch = git(cwd, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  const head = git(cwd, ['rev-parse', 'HEAD']);
  if (!branch || !head) throw new Error('cannot approve a push from a detached or empty HEAD');
  const ttl = Math.min(Math.max(1, Number(minutes) || DEFAULT_MINUTES), MAX_MINUTES);
  const rec = {
    action: 'push', repo_root: root, branch, head_sha: head,
    created_at: new Date(now).toISOString(), expires_at: new Date(now + ttl * 60000).toISOString(),
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const file = approvalPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(rec, null, 2) + '\n', { mode: 0o600 });
  return rec;
}

/** @returns {{ok:boolean, reason?:string, approval?:object}} */
function check(cwd, { now = Date.now(), localSha, branch: pushedBranch } = {}) {
  const root = repoRoot(cwd);
  if (!root) return { ok: false, reason: 'not a git repository' };
  let rec;
  try { rec = JSON.parse(fs.readFileSync(approvalPath(root), 'utf8')); } catch { return { ok: false, reason: 'no push approval on file' }; }
  if (rec.action !== 'push') return { ok: false, reason: 'approval is not for a push' };
  if (rec.repo_root !== root) return { ok: false, reason: 'approval is for a different repository' };
  if (!(Date.parse(rec.expires_at) > now)) return { ok: false, reason: 'push approval expired' };
  const branch = git(cwd, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  const head = git(cwd, ['rev-parse', 'HEAD']);
  const sha = localSha || head;
  if (rec.head_sha !== sha) return { ok: false, reason: `approval is bound to ${String(rec.head_sha).slice(0, 8)}, not ${String(sha).slice(0, 8)}` };
  if (rec.branch !== (pushedBranch || branch)) return { ok: false, reason: `approval is bound to branch ${rec.branch}` };
  return { ok: true, approval: rec };
}

/** Single-use: move the approval aside so it cannot authorize a second push. */
function consume(cwd) {
  const root = repoRoot(cwd);
  if (!root) return false;
  try { fs.renameSync(approvalPath(root), approvalPath(root) + `.used-${Date.now()}`); return true; } catch { return false; }
}

module.exports = { create, check, consume, approvalPath, MAX_MINUTES };
