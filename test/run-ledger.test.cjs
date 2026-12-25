'use strict';
// P1-01 / P1-03: append-only ledger, torn-line tolerance, leases, races, recovery.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const L = require(path.join(lib, 'run-ledger.cjs'));
const Lease = require(path.join(lib, 'run-lease.cjs'));
const WORKER = path.join(__dirname, 'helpers', 'ledger-worker.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ledger-'));
const newRun = () => { const root = tmp(); const { dir } = L.startRun(root, 'r1'); return { root, dir }; };
const exec = (args) => new Promise((resolve) => {
  const p = spawn(process.execPath, [WORKER, ...args], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; p.stdout.on('data', (d) => { out += d; });
  p.on('close', (code) => resolve({ code, out }));
});

test('fold is deterministic and rebuilds task state', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  const a = Lease.claim(dir, { task_id: 'T1', agent: 'w1' });
  assert.strictEqual(a.claimed, true);
  const f1 = L.foldRun(dir, { now: 1 });
  const f2 = L.foldRun(dir, { now: 1 });
  assert.deepStrictEqual(f1, f2);
  assert.strictEqual(f1.tasks.T1.status, 'claimed');
  assert.strictEqual(f1.tasks.T1.attempt, 1);
});

test('events are only appended, never rewritten', () => {
  const { dir } = newRun();
  const before = fs.readFileSync(L.eventsPath(dir), 'utf8');
  L.appendEvent(dir, { type: 'task_ready', task_id: 'T1' });
  const after = fs.readFileSync(L.eventsPath(dir), 'utf8');
  assert.ok(after.startsWith(before));
});

test('P1-01: fuzzed truncation never throws and loses at most the torn tail', () => {
  const { dir } = newRun();
  for (let i = 0; i < 20; i++) L.appendEvent(dir, { type: 'task_ready', task_id: `T${i}` });
  const full = fs.readFileSync(L.eventsPath(dir));
  for (let cut = 1; cut < full.length; cut += 7) {
    const { events } = L.parseEvents(full.subarray(0, cut).toString('utf8'));
    assert.ok(events.length <= 21);
    L.fold(events); // must not throw
  }
});

test('P1-01: append after a torn last line does not glue onto it', () => {
  const { dir } = newRun();
  fs.appendFileSync(L.eventsPath(dir), '{"type":"task_ready","task_id":"TORN"'); // no newline
  L.appendEvent(dir, { type: 'task_ready', task_id: 'GOOD' });
  const f = L.foldRun(dir);
  assert.ok(f.tasks.GOOD, 'the good event survives');
  assert.ok(!f.tasks.TORN);
  assert.ok(f.skipped_lines >= 1);
});

test('unknown event types never grant anything', () => {
  const f = L.fold([{ type: 'run_started', ts: new Date().toISOString() }, { type: 'task_verified_v2', task_id: 'T1' }]);
  assert.ok(!f.tasks.T1);
  assert.ok(f.warnings.some((w) => /unknown event/.test(w)));
});

test('P1-01: 10 concurrent appenders x 100 events all land, one per line', async () => {
  const { dir } = newRun();
  await Promise.all(Array.from({ length: 10 }, (_, i) => exec(['append', dir, `p${i}`, '100'])));
  const { events, skipped } = L.readEvents(dir);
  assert.strictEqual(skipped, 0);
  assert.strictEqual(events.filter((e) => e.type === 'task_ready').length, 1000);
});

test('P1-01: 10k-event fold is fast', () => {
  const events = Array.from({ length: 10000 }, (_, i) => ({ type: 'task_ready', task_id: `T${i % 500}`, ts: new Date().toISOString() }));
  L.fold(events); // warm-up (JIT)
  // Best of 5: the suite runs many processes in parallel, so one sample measures machine load, not the fold.
  let best = Infinity;
  for (let i = 0; i < 5; i++) { const t0 = process.hrtime.bigint(); L.fold(events); best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6); }
  assert.ok(best < 100, `best of 5 was ${best.toFixed(1)} ms`);
});

test('oversized event is rejected', () => {
  const { dir } = newRun();
  assert.throws(() => L.appendEvent(dir, { type: 'task_ready', task_id: 'x'.repeat(5000) }), /exceeds/);
});

test('invalid run id (path traversal) is rejected', () => {
  assert.throws(() => L.runDir('/tmp/x', '../../etc'), /invalid run id/);
});

test('P1-03: two concurrent claimants of one task — exactly one wins (50 trials)', async () => {
  for (let trial = 0; trial < 50; trial++) {
    const { dir } = newRun();
    Lease.declareTask(dir, { task_id: 'T1' });
    const rs = await Promise.all([exec(['claim', dir, 'T1', 'wA']), exec(['claim', dir, 'T1', 'wB'])]);
    const wins = rs.map((r) => JSON.parse(r.out)).filter((r) => r.claimed);
    assert.strictEqual(wins.length, 1, `trial ${trial}: ${rs.map((r) => r.out).join(' | ')}`);
    assert.strictEqual(L.foldRun(dir).tasks.T1.attempts, 1);
  }
});

test('P1-03: kill -9 a worker -> lease expires, recover reports it, another worker takes over', async () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  const child = spawn(process.execPath, [WORKER, 'hang-after-claim', dir, 'T1', 'doomed'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const first = await new Promise((res) => child.stdout.once('data', (d) => res(JSON.parse(String(d).trim()))));
  assert.strictEqual(first.claimed, true);
  child.kill('SIGKILL');
  await new Promise((r) => child.on('close', r));
  const later = Date.now() + 5000;
  const rec = Lease.recover(dir, { now: later, commitsFor: (id) => (id === 'T1' ? ['abc1234'] : []) });
  assert.strictEqual(rec.expired.length, 1);
  assert.strictEqual(rec.expired[0].task_id, 'T1');
  assert.strictEqual(rec.expired[0].half_done, true);
  const take = Lease.claim(dir, { task_id: 'T1', agent: 'rescuer' }, { now: later });
  assert.strictEqual(take.claimed, true);
  assert.strictEqual(take.attempt, 2);
  // fencing: the dead worker's nonce can no longer report
  assert.throws(() => Lease.report(dir, { task_id: 'T1', agent: 'doomed', nonce: first.nonce }, { now: later }), /no longer held/);
});

test('P1-03: live lease blocks a second claimant; heartbeat extends it', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  const t0 = 1_000_000;
  const a = Lease.claim(dir, { task_id: 'T1', agent: 'w1', ttl_s: 10 }, { now: t0 });
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'w2' }, { now: t0 + 1000 }).reason, 'LEASE_CONFLICT');
  Lease.heartbeat(dir, { task_id: 'T1', agent: 'w1', nonce: a.nonce, ttl_s: 10 }, { now: t0 + 9000 });
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'w2' }, { now: t0 + 15000 }).reason, 'LEASE_CONFLICT');
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'w2' }, { now: t0 + 25000 }).claimed, true);
});

test('P1-03: max_attempts stops a crash loop', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  let now = 1_000_000;
  for (let i = 0; i < 3; i++) { assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: `w${i}`, ttl_s: 1 }, { now }).claimed, true); now += 5000; }
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'w9', ttl_s: 1 }, { now }).reason, 'MAX_ATTEMPTS');
});

test('P1-03: re-run skips a task whose idempotency key is already reported', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'A', plan_id: 'P1', base_sha: 'deadbeef' });
  Lease.declareTask(dir, { task_id: 'A-rerun', plan_id: 'P1', base_sha: 'deadbeef' });
  const a = Lease.claim(dir, { task_id: 'A', agent: 'w' });
  Lease.report(dir, { task_id: 'A', agent: 'w', nonce: a.nonce, commit_sha: 'c0ffee' });
  assert.strictEqual(Lease.claim(dir, { task_id: 'A-rerun', agent: 'w' }).reason, 'DUPLICATE_IDEMPOTENCY_KEY');
});

test('reported is not verified', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  const a = Lease.claim(dir, { task_id: 'T1', agent: 'w' });
  Lease.report(dir, { task_id: 'T1', agent: 'w', nonce: a.nonce });
  assert.strictEqual(L.foldRun(dir).tasks.T1.status, 'reported');
});

test('P1-03 regression: a claim file that is empty/mid-write is held, not stolen', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  fs.mkdirSync(path.join(dir, 'claims'), { recursive: true });
  fs.writeFileSync(Lease.claimFile(dir, 'T1'), ''); // what open(wx) leaves before the content lands
  const r = Lease.claim(dir, { task_id: 'T1', agent: 'thief' });
  assert.strictEqual(r.claimed, false);
  assert.strictEqual(r.reason, 'LEASE_CONFLICT');
  // an OLD unreadable claim (crash junk) is recoverable
  const old = new Date(Date.now() - 10_000);
  fs.utimesSync(Lease.claimFile(dir, 'T1'), old, old);
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'rescuer' }).claimed, true);
});

test('P1-09: a halted run admits no new claims; resume needs a named human', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  Lease.halt(dir, { reason: 'incident' });
  const r = Lease.claim(dir, { task_id: 'T1', agent: 'w' });
  assert.strictEqual(r.reason, 'RUN_HALTED');
  assert.throws(() => Lease.resume(dir, {}), /--by/);
  Lease.resume(dir, { by: 'owner' });
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'w' }).claimed, true);
  assert.strictEqual(L.foldRun(dir).run.resumed_by, 'owner');
});

test('P1-09: a quarantined task is never claimable and its live claim is dropped', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' }); Lease.declareTask(dir, { task_id: 'T2' });
  const a = Lease.claim(dir, { task_id: 'T1', agent: 'w' });
  Lease.quarantine(dir, { task_id: 'T1', reason: 'secret in output' });
  assert.throws(() => Lease.report(dir, { task_id: 'T1', agent: 'w', nonce: a.nonce }), /no longer held/);
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'x' }).reason, 'QUARANTINED');
  assert.strictEqual(Lease.claim(dir, { task_id: 'T2', agent: 'x' }).claimed, true, 'other tasks unaffected');
});

test('P1-09: budget breach records the event and halts; unknown usage never halts', () => {
  const { dir } = newRun();
  assert.strictEqual(Lease.enforceBudget(dir, { max_tokens: 10 }, { tokens: null }).ok, true);
  assert.strictEqual(L.foldRun(dir).run.status, 'running');
  Lease.enforceBudget(dir, { max_spawns: 2 }, { spawns: 5 });
  const f = L.foldRun(dir);
  assert.strictEqual(f.run.status, 'halted');
  assert.match(f.run.halt_reason, /spawns/);
  assert.ok(L.readEvents(dir).events.some((e) => e.type === 'budget_exceeded'));
});

test('P1-07: observeUsage wall_ms breach via enforceBudget halts the run', () => {
  const B = require(path.join(lib, 'budget.cjs'));
  const { dir } = newRun();
  const fold = L.foldRun(dir);
  assert.ok(fold.run.started_at);
  const startedMs = Date.parse(fold.run.started_at);
  const usage = B.observeUsage(fold, { now: startedMs + 10_000 });
  assert.strictEqual(usage.wall_ms, 10_000);
  Lease.enforceBudget(dir, { max_wall_ms: 5_000 }, usage);
  const f = L.foldRun(dir);
  assert.strictEqual(f.run.status, 'halted');
  assert.match(f.run.halt_reason, /wall_ms/);
});

test('P1-07: gateWallBudget blocks when active run exceeds max_wall_ms; no budget stays allow', () => {
  const root = tmp();
  const { dir } = L.startRun(root, 'r-wall');
  assert.strictEqual(Lease.gateWallBudget(root).allowed, true, 'no budget.json => allow');
  const startedMs = Date.parse(L.foldRun(dir).run.started_at);
  Lease.writeBudget(dir, { max_wall_ms: 5_000 });
  assert.strictEqual(Lease.gateWallBudget(root, { now: startedMs + 1_000 }).allowed, true);
  const blocked = Lease.gateWallBudget(root, { now: startedMs + 10_000 });
  assert.strictEqual(blocked.allowed, false);
  assert.match(blocked.reason, /wall_ms/);
  assert.strictEqual(L.foldRun(dir).run.status, 'halted');
});

test('requeue sends a reported task back (attempts kept); verified/quarantined cannot be requeued', () => {
  const { dir } = newRun();
  Lease.declareTask(dir, { task_id: 'T1' });
  const a = Lease.claim(dir, { task_id: 'T1', agent: 'w' });
  Lease.report(dir, { task_id: 'T1', agent: 'w', nonce: a.nonce });
  assert.strictEqual(L.foldRun(dir).tasks.T1.status, 'reported');
  Lease.requeue(dir, { task_id: 'T1', reason: 'gate refused' });
  const f = L.foldRun(dir).tasks.T1;
  assert.strictEqual(f.status, 'ready'); assert.strictEqual(f.attempts, 1);
  assert.strictEqual(Lease.claim(dir, { task_id: 'T1', agent: 'w2' }).attempt, 2);
  Lease.quarantine(dir, { task_id: 'T1', reason: 'x' });
  assert.throws(() => Lease.requeue(dir, { task_id: 'T1' }), /cannot requeue/);
});
