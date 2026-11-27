'use strict';
// P3-01/02: worker outcomes become `reported`, never verified; crashes are left for recovery.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const L = require(path.join(lib, 'run-ledger.cjs'));
const Lease = require(path.join(lib, 'run-lease.cjs'));
const R = require(path.join(lib, 'runtime', 'contract.cjs'));
const inline = require(path.join(lib, 'runtime', 'inline.cjs'));

function run() { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-rt-')); const { dir } = L.startRun(root, 'r1'); Lease.declareTask(dir, { task_id: 'T1' }); return dir; }
const fake = (fn) => ({ name: 'fake', capabilities: () => ({}), dispatch: fn });
const job = { task: { id: 'T1', objective: 'do it' }, agent: 'w' };

test('a worker that says status:reported is recorded as reported, NOT verified', async () => {
  const dir = run();
  const r = await R.runTask(fake(async (env) => ({ task_id: env.task_id, status: 'reported', commit_sha: 'abc1234', summary: 'ok' })), dir, job);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(L.foldRun(dir).tasks.T1.status, 'reported');
});

test('process-exit-0-style claims of "done"/"verified" are rejected, task fails closed', async () => {
  for (const status of ['done', 'verified', 'complete', 'success']) {
    const dir = run();
    const r = await R.runTask(fake(async (env) => ({ task_id: env.task_id, status })), dir, job);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.code, 'INVALID_RESULT');
    assert.notStrictEqual(L.foldRun(dir).tasks.T1.status, 'verified');
    assert.strictEqual(L.foldRun(dir).tasks.T1.status, 'failed');
  }
});

test('adapter crash reports nothing and leaves the lease for recovery', async () => {
  const dir = run();
  const r = await R.runTask(fake(async () => { throw new Error('pane died'); }), dir, { ...job, ttl_s: 1 }, { now: 1_000_000 });
  assert.strictEqual(r.code, 'ADAPTER_CRASH');
  assert.strictEqual(L.foldRun(dir, { now: 1_000_000 }).tasks.T1.status, 'claimed');
  assert.strictEqual(Lease.recover(dir, { now: 1_000_000 + 5000 }).expired.length, 1);
});

test('result for the wrong task is rejected; oversized summary rejected', async () => {
  const dir = run();
  const r = await R.runTask(fake(async () => ({ task_id: 'OTHER', status: 'reported' })), dir, job);
  assert.strictEqual(r.code, 'INVALID_RESULT');
  const dir2 = run();
  const r2 = await R.runTask(fake(async (e) => ({ task_id: e.task_id, status: 'reported', summary: 'x'.repeat(5000) })), dir2, job);
  assert.strictEqual(r2.code, 'INVALID_RESULT');
});

test('blocked/failed results are recorded as failed with the reason', async () => {
  const dir = run();
  const r = await R.runTask(fake(async (e) => ({ task_id: e.task_id, status: 'blocked', summary: 'needs owner' })), dir, job);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(L.foldRun(dir).tasks.T1.status, 'failed');
});

test('envelope is small and carries no transcript; requires identity fields', () => {
  const env = R.buildEnvelope({ run_id: 'r', task: { id: 'T', objective: 'o'.repeat(9000) }, attempt: 1, nonce: 'n', claims: ['src/'] });
  assert.ok(JSON.stringify(env).length < 6000);
  assert.throws(() => R.buildEnvelope({ run_id: 'r', task: { id: 'T' } }), /needs attempt/);
});

test('inline adapter declares it executes nothing', () => {
  assert.strictEqual(inline.capabilities().spawns_processes, false);
});
