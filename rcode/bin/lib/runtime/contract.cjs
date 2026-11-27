'use strict';
/**
 * runtime/contract.cjs — P3-01/P3-02: the task envelope, the result contract
 * and the RuntimeAdapter interface. An adapter's outcome can only ever become
 * `reported` (or failed/blocked): it can never grant completion — that is the
 * gate runner + completion grant's job. Adapters are optional edge code;
 * the default `inline` adapter executes nothing itself.
 */
const L = require('../run-ledger.cjs');
const Lease = require('../run-lease.cjs');

const RESULT_STATUSES = new Set(['reported', 'failed', 'blocked']);
const SUMMARY_MAX = 2048;

/** What a worker receives: small, explicit, no transcript, no whole-framework dump. */
function buildEnvelope({ run_id, task, attempt, nonce, claims = [], acceptance = [], gates = [], context_refs = [], caps = {} }) {
  for (const [k, v] of Object.entries({ run_id, 'task.id': task && task.id, attempt, nonce })) {
    if (v == null) throw new L.LedgerError('INVALID_INPUT', `envelope needs ${k}`);
  }
  return {
    schema_version: 1, run_id, task_id: task.id, attempt, nonce,
    objective: String(task.objective || '').slice(0, 4000), claims, acceptance, gates, context_refs, caps,
    rules: ['Report via the result contract only; do not mark anything verified.', 'Stay inside your claims.'],
  };
}

/** Validate an adapter's/worker's result. Anything that is not a known status is rejected. */
function validateResult(r, envelope) {
  const errors = [];
  if (!r || typeof r !== 'object') return { ok: false, errors: ['result must be an object'] };
  if (r.task_id !== envelope.task_id) errors.push('task_id does not match the envelope');
  if (!RESULT_STATUSES.has(r.status)) errors.push(`status must be one of ${[...RESULT_STATUSES].join(', ')} (verified/done/complete are not accepted from a worker)`);
  if (r.summary != null && String(r.summary).length > SUMMARY_MAX) errors.push(`summary exceeds ${SUMMARY_MAX} chars`);
  if (r.commit_sha != null && !/^[0-9a-f]{7,40}$/i.test(String(r.commit_sha))) errors.push('commit_sha is not a hex sha');
  if (r.files_changed != null && !Array.isArray(r.files_changed)) errors.push('files_changed must be an array');
  return { ok: errors.length === 0, errors };
}

/**
 * Claim -> dispatch -> record the outcome as reported/failed. Never grants.
 * @param {{name:string, capabilities:()=>object, dispatch:(envelope)=>Promise<object>}} adapter
 */
async function runTask(adapter, dir, { task, agent, run_id = require('path').basename(dir), claims = [], acceptance = [], gates = [], ttl_s = 300 }, { now } = {}) {
  const c = Lease.claim(dir, { task_id: task.id, agent, ttl_s }, { now });
  if (!c.claimed) return { ok: false, code: c.reason, claim: c };
  const envelope = buildEnvelope({ run_id, task, attempt: c.attempt, nonce: c.nonce, claims, acceptance, gates });
  let result;
  try { result = await adapter.dispatch(envelope); } catch (e) {
    // A crashed adapter leaves the lease to expire; recover() will list it. Nothing is reported.
    return { ok: false, code: 'ADAPTER_CRASH', message: String(e && e.message).slice(0, 200), left_for_recovery: true };
  }
  const v = validateResult(result, envelope);
  if (!v.ok) { Lease.fail(dir, { task_id: task.id, agent, nonce: c.nonce, reason: `invalid result: ${v.errors.join('; ')}` }, { now }); return { ok: false, code: 'INVALID_RESULT', errors: v.errors }; }
  if (result.status === 'reported') { Lease.report(dir, { task_id: task.id, agent, nonce: c.nonce, commit_sha: result.commit_sha || null }, { now }); return { ok: true, status: 'reported' }; }
  Lease.fail(dir, { task_id: task.id, agent, nonce: c.nonce, reason: `${result.status}: ${String(result.summary || '').slice(0, 300)}` }, { now });
  return { ok: false, code: result.status.toUpperCase(), status: 'failed' };
}

module.exports = { buildEnvelope, validateResult, runTask, RESULT_STATUSES };
