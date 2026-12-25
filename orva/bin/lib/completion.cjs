'use strict';
/**
 * completion.cjs — P2-03: a task becomes `verified` only from evidence.
 *
 * Every gate whose required_for includes "task" must have a ledger entry for
 * THIS task and attempt that: passed (exit 0, no signal/timeout), was run at
 * the CURRENT HEAD on a clean tree, has a stable HEAD, and whose evidence file
 * still hashes to what the ledger recorded. No configured gates => the task
 * cannot be verified; a human may record an explicit, distinct acceptance
 * (`accepted_unverified`). A worker's report never grants anything.
 */
const L = require('./run-ledger.cjs');
const G = require('./gate-runner.cjs');

function check(root, runDir, taskId, { now = Date.now() } = {}) {
  const state = L.foldRun(runDir, { now });
  const t = state.tasks[taskId];
  if (!t) return { granted: false, code: 'INVALID_INPUT', reasons: [`unknown task ${taskId}`] };
  if (t.status === 'verified') return { granted: true, already: true, reasons: [] };
  if (t.status !== 'reported') return { granted: false, code: 'GATE_FAILED', reasons: [`task is '${t.status}', a worker must report it first`] };

  const cfg = G.loadGates(root);
  const required = cfg.gates.filter((g) => Array.isArray(g.required_for) && g.required_for.includes('task'));
  if (required.length === 0) {
    return { granted: false, code: 'GATE_FAILED', reasons: ['no required gates configured: completion is unverified (a human may accept explicitly)'], unverified: true };
  }
  const head = G.gitHead(root);
  const reasons = [];
  const used = [];
  for (const g of required) {
    const e = t.gates[g.id];
    if (!e) { reasons.push(`gate ${g.id}: no evidence recorded`); continue; }
    if (e.status !== 'passed' || e.exit_code !== 0) { reasons.push(`gate ${g.id}: ${e.status} (exit ${e.exit_code})`); continue; }
    if (!e.valid) { reasons.push(`gate ${g.id}: evidence invalid (HEAD moved while it ran)`); continue; }
    if (e.head !== head) { reasons.push(`gate ${g.id}: stale — evidence is for ${String(e.head).slice(0, 8)}, HEAD is ${String(head).slice(0, 8)}`); continue; }
    if (e.tree_dirty !== false) { reasons.push(`gate ${g.id}: ran on a dirty/unknown tree`); continue; }
    if (G.treeDirty(root) !== false) { reasons.push(`gate ${g.id}: working tree is dirty now`); continue; }
    const v = G.verifyEvidence(root, e);
    if (!v.ok) { reasons.push(`gate ${g.id}: ${v.reason}`); continue; }
    const rec = v.record;
    if (rec.task_id !== taskId || (rec.attempt != null && t.attempt != null && rec.attempt !== t.attempt)) { reasons.push(`gate ${g.id}: evidence belongs to another task/attempt`); continue; }
    if (JSON.stringify(rec.argv) !== JSON.stringify(g.argv)) { reasons.push(`gate ${g.id}: command changed since the evidence was recorded`); continue; }
    used.push({ gate_id: g.id, evidence_sha256: e.evidence_sha256 });
  }
  if (reasons.length) return { granted: false, code: 'GATE_FAILED', reasons };
  return { granted: true, reasons: [], evidence: used, git_head: head };
}

/** Grant (append task_verified) only when check() passes. */
function grant(root, runDir, taskId, opts = {}) {
  const c = check(root, runDir, taskId, opts);
  if (!c.granted) return c;
  if (c.already) return c;
  L.appendEvent(runDir, { type: 'task_verified', task_id: taskId, git_head: c.git_head, evidence: c.evidence }, { now: opts.now });
  return c;
}

/** Human acceptance of an UNVERIFIED completion: recorded as distinct, never as verified. */
function acceptUnverified(runDir, taskId, { by, reason }, { now } = {}) {
  if (!by || !reason) throw new L.LedgerError('INVALID_INPUT', 'accept needs --by and --reason');
  L.appendEvent(runDir, { type: 'approval_granted', task_id: taskId, action: 'accept_unverified', by: String(by).slice(0, 80), reason: String(reason).slice(0, 300) }, { now });
  L.appendEvent(runDir, { type: 'task_verified', task_id: taskId, accepted_unverified: true, evidence: [] }, { now });
  return { accepted_unverified: true };
}

module.exports = { check, grant, acceptUnverified };
