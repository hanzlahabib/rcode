'use strict';
/**
 * run-lease.cjs — P1-03: claims, leases, fencing, attempts, recovery.
 *
 * A claim is an O_EXCL file (`claims/<task>.claim`) plus a ledger event, so two
 * concurrent claimants of one task cannot both win. A lease is claim.expires;
 * heartbeat extends it; an expired claim can be taken over by renaming it aside
 * (rename is atomic: exactly one taker wins). `nonce` is the fencing token: a
 * worker whose claim was taken over fails its next heartbeat/report with
 * LEASE_CONFLICT and must stop. Local-only coordination between cooperating
 * processes of one user; not a security boundary.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const L = require('./run-ledger.cjs');

const DEFAULT_TTL_S = 300;
const DEFAULT_MAX_ATTEMPTS = 3;

const claimDir = (dir) => path.join(dir, 'claims');
const claimFile = (dir, taskId) => path.join(claimDir(dir), `${taskId.replace(/[^A-Za-z0-9._-]/g, '_')}.claim`);

/**
 * Exclusive create WITH its content already in place: write a private temp file,
 * then hard-link it to the target (link fails with EEXIST if the target exists,
 * and a reader can never observe a half-written claim, unlike open(wx) + write).
 */
function writeJsonExcl(file, obj) {
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  const fd = fs.openSync(tmp, 'wx', 0o644);
  try { fs.writeSync(fd, JSON.stringify(obj)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.linkSync(tmp, file); } finally { try { fs.unlinkSync(tmp); } catch { /* already gone */ } }
}
function readClaim(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }

/** Mark a task ready (idempotent: re-declaring an existing task is a no-op). */
function declareTask(dir, { task_id, depends_on = [], plan_id = null, base_sha = null }, { now } = {}) {
  const state = L.foldRun(dir, { now });
  if (state.tasks[task_id]) return { declared: false, reason: 'exists' };
  const idempotency_key = plan_id && base_sha ? crypto.createHash('sha256').update(`${plan_id}\n${base_sha}`).digest('hex').slice(0, 16) : null;
  L.appendEvent(dir, { type: 'task_ready', task_id, depends_on, idempotency_key, plan_id, base_sha }, { now });
  return { declared: true, idempotency_key };
}

/** @returns {{claimed:boolean, reason?:string, nonce?:string, attempt?:number, holder?:string}} */
function claim(dir, { task_id, agent, ttl_s = DEFAULT_TTL_S, max_attempts = DEFAULT_MAX_ATTEMPTS }, { now = Date.now() } = {}) {
  const state = L.foldRun(dir, { now });
  const t = state.tasks[task_id];
  if (state.run.status === 'halted') return { claimed: false, reason: 'RUN_HALTED', detail: state.run.halt_reason };
  if (!t) return { claimed: false, reason: 'UNKNOWN_TASK' };
  if (t.status === 'quarantined') return { claimed: false, reason: 'QUARANTINED', detail: t.quarantine_reason };
  if (['verified', 'reported', 'cancelled'].includes(t.status)) return { claimed: false, reason: 'ALREADY_DONE', status: t.status };
  // Re-run skips work whose idempotency key already produced a verified/reported task.
  if (t.idempotency_key) {
    const dup = Object.values(state.tasks).find((o) => o.id !== task_id && o.idempotency_key === t.idempotency_key && ['verified', 'reported'].includes(o.status));
    if (dup) return { claimed: false, reason: 'DUPLICATE_IDEMPOTENCY_KEY', of: dup.id };
  }
  if (t.attempts >= max_attempts) return { claimed: false, reason: 'MAX_ATTEMPTS', attempts: t.attempts };
  fs.mkdirSync(claimDir(dir), { recursive: true });
  const file = claimFile(dir, task_id);
  const nonce = crypto.randomBytes(8).toString('hex');
  const rec = { task_id, agent, nonce, claimed_at: now, expires_ms: now + ttl_s * 1000 };
  for (let tries = 0; tries < 3; tries++) {
    try { writeJsonExcl(file, rec); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const cur = readClaim(file);
      if (cur && cur.expires_ms > now) return { claimed: false, reason: 'LEASE_CONFLICT', holder: cur.agent };
      // Unreadable claim: held by someone mid-write unless it is old (defence in depth;
      // writeJsonExcl never exposes partial content, but a crash could leave junk).
      if (!cur) { let age = Infinity; try { age = Date.now() - fs.statSync(file).mtimeMs; } catch { /* vanished */ } if (age < 2000) return { claimed: false, reason: 'LEASE_CONFLICT' }; }
      // Expired (or unreadable) claim: take it over. Only one renamer succeeds.
      try { fs.renameSync(file, `${file}.stale-${nonce}`); } catch { /* someone else took it; loop and observe */ }
      if (tries === 2) return { claimed: false, reason: 'LEASE_CONFLICT' };
    }
  }
  const attempt = Math.max(t.attempts, state.tasks[task_id].attempt || 0) + 1;
  L.appendEvent(dir, { type: 'task_claimed', task_id, agent, ttl_s, attempt, nonce_hint: nonce.slice(0, 4) }, { now });
  return { claimed: true, nonce, attempt, expires_ms: rec.expires_ms };
}

function assertOwner(dir, task_id, agent, nonce, now) {
  const cur = readClaim(claimFile(dir, task_id));
  if (!cur || cur.nonce !== nonce || cur.agent !== agent) {
    const e = new L.LedgerError('LEASE_CONFLICT', `claim on ${task_id} is no longer held by ${agent} (taken over or released)`);
    throw e;
  }
  if (cur.expires_ms <= now) throw new L.LedgerError('LEASE_CONFLICT', `lease on ${task_id} expired`);
  return cur;
}

function heartbeat(dir, { task_id, agent, nonce, ttl_s = DEFAULT_TTL_S }, { now = Date.now() } = {}) {
  const cur = assertOwner(dir, task_id, agent, nonce, now);
  const next = { ...cur, expires_ms: now + ttl_s * 1000 };
  const tmp = `${claimFile(dir, task_id)}.hb-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(next));
  fs.renameSync(tmp, claimFile(dir, task_id));
  const state = L.foldRun(dir, { now });
  L.appendEvent(dir, { type: 'task_heartbeat', task_id, agent, ttl_s, attempt: state.tasks[task_id]?.attempt }, { now });
  return { ok: true, expires_ms: next.expires_ms };
}

/** Worker says it is done. This is `reported`, never `verified`. Releases the claim. */
function report(dir, { task_id, agent, nonce, commit_sha = null }, { now = Date.now() } = {}) {
  assertOwner(dir, task_id, agent, nonce, now);
  L.appendEvent(dir, { type: 'task_reported', task_id, agent, commit_sha }, { now });
  try { fs.unlinkSync(claimFile(dir, task_id)); } catch { /* already gone */ }
  return { ok: true, status: 'reported' };
}

function fail(dir, { task_id, agent, nonce, reason = '' }, { now = Date.now() } = {}) {
  assertOwner(dir, task_id, agent, nonce, now);
  L.appendEvent(dir, { type: 'task_failed', task_id, agent, reason: String(reason).slice(0, 500) }, { now });
  try { fs.unlinkSync(claimFile(dir, task_id)); } catch { /* ignore */ }
  return { ok: true, status: 'failed' };
}

/**
 * List expired leases and half-done attempts. `commitsFor(task_id)` returns commit
 * SHAs on the branch that mention the task (injected so tests need no real git).
 */
function recover(dir, { now = Date.now(), commitsFor = () => [] } = {}) {
  const state = L.foldRun(dir, { now });
  const expired = Object.values(state.tasks).filter((t) => t.lease_expired).map((t) => {
    const commits = commitsFor(t.id);
    return { task_id: t.id, agent: t.claimed_by, attempt: t.attempt, expired_for_ms: now - t.lease_expires_ms, commits, half_done: commits.length > 0 };
  });
  return { expired, torn_tail: state.torn_tail, skipped_lines: state.skipped_lines };
}

/** Send a refused (reported/failed) task back for another attempt. Verified and quarantined tasks cannot be requeued. */
function requeue(dir, { task_id, reason }, { now } = {}) {
  const t = L.foldRun(dir, { now }).tasks[task_id];
  if (!t) throw new L.LedgerError('INVALID_INPUT', `unknown task ${task_id}`);
  if (['verified', 'quarantined'].includes(t.status)) throw new L.LedgerError('INVALID_INPUT', `cannot requeue a ${t.status} task`);
  try { fs.unlinkSync(claimFile(dir, task_id)); } catch { /* none */ }
  L.appendEvent(dir, { type: 'task_requeued', task_id, reason: String(reason || '').slice(0, 300) }, { now });
  return { requeued: true, attempts: t.attempts };
}

/** Stop admitting work for the whole run. Existing leases are left to expire; nothing is deleted. */
function halt(dir, { reason }, { now } = {}) {
  L.appendEvent(dir, { type: 'run_halted', reason: String(reason || 'unspecified').slice(0, 300) }, { now });
  return { halted: true };
}
/** Resume needs a named human (`by`); recorded for audit. Same-user processes could still forge it (tamper-evident only). */
function resume(dir, { by }, { now } = {}) {
  if (!by) throw new L.LedgerError('INVALID_INPUT', 'resume needs --by <name>');
  L.appendEvent(dir, { type: 'run_resumed', by: String(by).slice(0, 80) }, { now });
  return { resumed: true };
}
/** Quarantine one task (e.g. suspected secret leak): never claimable again until a human re-declares it. */
function quarantine(dir, { task_id, reason }, { now } = {}) {
  L.appendEvent(dir, { type: 'task_quarantined', task_id, reason: String(reason || 'unspecified').slice(0, 300) }, { now });
  try { fs.unlinkSync(claimFile(dir, task_id)); } catch { /* no live claim */ }
  return { quarantined: true };
}
/** Check a budget against observed usage; on breach record it and halt the run. Unknown usage never halts. */
function enforceBudget(dir, budget, usage, { now } = {}) {
  const r = require('./budget.cjs').check(budget, usage);
  if (!r.ok) {
    L.appendEvent(dir, { type: 'budget_exceeded', exceeded: r.exceeded }, { now });
    halt(dir, { reason: `budget exceeded: ${r.exceeded.map((x) => x.dimension).join(', ')}` }, { now });
  }
  return r;
}

/** Optional per-run ceilings: `.rcode/runs/<id>/budget.json` (`max_wall_ms`, …). */
function readBudget(dir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'budget.json'), 'utf8'));
    return raw && typeof raw === 'object' ? raw : null;
  } catch { return null; }
}

function writeBudget(dir, budget) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'budget.json'), `${JSON.stringify(budget, null, 2)}\n`);
  return budget;
}

/**
 * P1-07 / OPT-13 slice: when an active run has max_wall_ms, block further Task
 * spawns after wall clock exceeds the ceiling (observeUsage from started_at).
 * No active run / no budget.json / unknown tokens → allow (fail open).
 */
function gateWallBudget(projectRoot, { now = Date.now() } = {}) {
  const B = require('./budget.cjs');
  let ids;
  try { ids = fs.readdirSync(L.runsRoot(projectRoot)); } catch { return { allowed: true }; }
  for (const id of ids) {
    const dir = L.runDir(projectRoot, id);
    let fold;
    try { fold = L.foldRun(dir); } catch { continue; }
    if (fold.run?.status !== 'running') continue;
    const budget = readBudget(dir);
    if (!budget || !Number.isFinite(budget.max_wall_ms)) continue;
    const usage = B.observeUsage(fold, { now });
    const r = enforceBudget(dir, budget, usage, { now });
    if (!r.ok) {
      return {
        allowed: false,
        reason: `run wall_ms budget exceeded (${usage.wall_ms}>${budget.max_wall_ms})`,
        run_id: fold.run.id || id,
        exceeded: r.exceeded,
      };
    }
  }
  return { allowed: true };
}

module.exports = {
  requeue, halt, resume, quarantine, enforceBudget, gateWallBudget, readBudget, writeBudget,
  declareTask, claim, heartbeat, report, fail, recover, claimFile, DEFAULT_TTL_S, DEFAULT_MAX_ATTEMPTS,
};
