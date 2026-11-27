'use strict';
// P3-05: outbox sync with a fake tracker client. The tracker is told progress/evidence, never verification.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const L = require(path.join(lib, 'run-ledger.cjs'));
const Lease = require(path.join(lib, 'run-lease.cjs'));
const O = require(path.join(lib, 'tracker-outbox.cjs'));

function run() { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ob-')); return L.startRun(root, 'r1').dir; }
const fakeClient = (fail = () => false) => { const got = []; return { got, apply: async (op, { idempotencyKey }) => { if (fail(op)) throw new Error('503'); got.push({ ...op, key: idempotencyKey }); } }; };

test('verify / approve / close operations can never be queued', () => {
  const dir = run();
  for (const kind of ['verify', 'approve', 'close', 'complete', 'task_verified']) assert.throws(() => O.enqueue(dir, { kind, task_id: 'T1' }), /human steps/);
});

test('ledger -> ops: claimed/reported/verified map to claim/progress/evidence_note only', async () => {
  const dir = run();
  for (const id of ['A', 'B', 'C']) Lease.declareTask(dir, { task_id: id });
  Lease.claim(dir, { task_id: 'A', agent: 'w1' });
  const b = Lease.claim(dir, { task_id: 'B', agent: 'w2' }); Lease.report(dir, { task_id: 'B', agent: 'w2', nonce: b.nonce });
  const c = Lease.claim(dir, { task_id: 'C', agent: 'w3' }); Lease.report(dir, { task_id: 'C', agent: 'w3', nonce: c.nonce });
  L.appendEvent(dir, { type: 'task_verified', task_id: 'C', evidence: [{ gate_id: 'build', evidence_sha256: 'a'.repeat(64) }] });
  O.sync(dir);
  const client = fakeClient();
  const r = await O.flush(dir, client);
  assert.strictEqual(r.failed, 0);
  assert.ok(client.got.every((o) => O.ALLOWED_KINDS.has(o.kind)));
  assert.ok(!client.got.some((o) => /^(verified|complete|done|closed|approved)$/i.test(o.status || '')));
  assert.ok(client.got.some((o) => o.task_id === 'C' && o.status === 'locally_verified_awaiting_human_review'));
  assert.ok(client.got.some((o) => o.kind === 'evidence_note' && /build:aaaaaaaaaaaa/.test(o.ref)));
});

test('re-syncing and re-flushing never duplicates delivery (idempotent)', async () => {
  const dir = run(); Lease.declareTask(dir, { task_id: 'A' }); Lease.claim(dir, { task_id: 'A', agent: 'w' });
  const client = fakeClient();
  O.sync(dir); await O.flush(dir, client);
  O.sync(dir); O.sync(dir); await O.flush(dir, client);
  assert.strictEqual(client.got.length, 1);
});

test('a failing tracker leaves ops queued; a later flush delivers them exactly once', async () => {
  const dir = run(); Lease.declareTask(dir, { task_id: 'A' }); Lease.claim(dir, { task_id: 'A', agent: 'w' });
  O.sync(dir);
  const down = fakeClient(() => true);
  const r1 = await O.flush(dir, down);
  assert.strictEqual(r1.sent, 0); assert.strictEqual(r1.failed, 1);
  const up = fakeClient();
  const r2 = await O.flush(dir, up);
  assert.strictEqual(r2.sent, 1);
  assert.strictEqual((await O.flush(dir, up)).pending, 0);
});

test('dry run sends nothing and the local ledger is never modified by syncing', async () => {
  const dir = run(); Lease.declareTask(dir, { task_id: 'A' }); Lease.claim(dir, { task_id: 'A', agent: 'w' });
  const before = fs.readFileSync(L.eventsPath(dir), 'utf8');
  O.sync(dir);
  const client = fakeClient();
  assert.deepStrictEqual((await O.flush(dir, client, { dryRun: true })).sent, 0);
  assert.strictEqual(client.got.length, 0);
  assert.strictEqual(fs.readFileSync(L.eventsPath(dir), 'utf8'), before);
});
