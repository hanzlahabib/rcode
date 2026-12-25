'use strict';
/**
 * tracker-outbox.cjs — P3-05: optional, outbox-based tracker sync (Project OS or
 * any tracker). The local ledger stays the source of truth; the tracker only
 * ever receives claim / progress / evidence_note operations. A tracker can
 * never be told a task is verified, approved or closed: that is a human step
 * in the tracker, and local verification is a separate local fact.
 * Delivery is at-least-once with idempotency keys; failures stay queued.
 * `client` is injected, so nothing here talks to a network on its own.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const L = require('./run-ledger.cjs');

const ALLOWED_KINDS = new Set(['claim', 'progress', 'evidence_note']);
const outboxPath = (dir) => path.join(dir, 'tracker-outbox.jsonl');
const acksPath = (dir) => path.join(dir, 'tracker-acks.jsonl');
const readLines = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };

function keyFor(op) { return crypto.createHash('sha256').update(JSON.stringify([op.kind, op.task_id, op.status || '', op.ref || ''])).digest('hex').slice(0, 24); }

/** Queue one operation (idempotent: the same operation is queued once). */
function enqueue(dir, op) {
  if (!ALLOWED_KINDS.has(op.kind)) {
    const e = new L.LedgerError('APPROVAL_REQUIRED', `tracker op '${op.kind}' is not allowed: verify/approve/close are human steps in the tracker`); throw e;
  }
  const rec = { ...op, idempotency_key: keyFor(op), queued_at: new Date().toISOString() };
  if (readLines(outboxPath(dir)).some((o) => o.idempotency_key === rec.idempotency_key)) return { queued: false, reason: 'duplicate' };
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(outboxPath(dir), JSON.stringify(rec) + '\n');
  return { queued: true, idempotency_key: rec.idempotency_key };
}

/** Derive operations from the ledger. Local `verified` is reported to the tracker as progress + an evidence note, never as completion. */
function deriveFromLedger(dir) {
  const f = L.foldRun(dir);
  const ops = [];
  for (const t of Object.values(f.tasks)) {
    if (t.status === 'claimed') ops.push({ kind: 'claim', task_id: t.id, status: 'in_progress', agent: t.claimed_by });
    if (t.status === 'reported') ops.push({ kind: 'progress', task_id: t.id, status: 'reported_awaiting_verification' });
    if (t.status === 'verified') {
      ops.push({ kind: 'progress', task_id: t.id, status: 'locally_verified_awaiting_human_review' });
      ops.push({ kind: 'evidence_note', task_id: t.id, ref: (t.verified.evidence || []).map((e) => `${e.gate_id}:${String(e.evidence_sha256).slice(0, 12)}`).join(',') || (t.verified.accepted_unverified ? 'accepted_unverified' : '') });
    }
  }
  return ops;
}

function sync(dir) { return deriveFromLedger(dir).map((op) => enqueue(dir, op)); }

/** Deliver un-acked operations. A client failure leaves the op queued; nothing is lost or duplicated by retrying. */
async function flush(dir, client, { dryRun = false } = {}) {
  const acked = new Set(readLines(acksPath(dir)).map((a) => a.idempotency_key));
  const pending = readLines(outboxPath(dir)).filter((o) => !acked.has(o.idempotency_key));
  if (dryRun) return { pending: pending.length, sent: 0, failed: 0, dry_run: true };
  let sent = 0; let failed = 0; const errors = [];
  for (const op of pending) {
    try {
      await client.apply(op, { idempotencyKey: op.idempotency_key });
      fs.appendFileSync(acksPath(dir), JSON.stringify({ idempotency_key: op.idempotency_key, acked_at: new Date().toISOString() }) + '\n');
      sent++;
    } catch (e) { failed++; errors.push(String(e.message).slice(0, 120)); }
  }
  return { pending: pending.length, sent, failed, errors };
}

module.exports = { enqueue, deriveFromLedger, sync, flush, ALLOWED_KINDS };
