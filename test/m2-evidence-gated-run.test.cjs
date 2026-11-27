'use strict';
// M2 proof: recoverable, evidence-gated execution. Real git repo, real processes, no mocks of the gate.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const L = require(path.join(lib, 'run-ledger.cjs'));
const Lease = require(path.join(lib, 'run-lease.cjs'));
const G = require(path.join(lib, 'gate-runner.cjs'));
const C = require(path.join(lib, 'completion.cjs'));
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });
const NODE = process.execPath;

function project(gates, { approve = true } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-m2-')));
  git(root, 'init', '-q'); git(root, 'config', 'user.email', 't@e.t'); git(root, 'config', 'user.name', 'T'); git(root, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, 'app.txt'), 'ok\n');
  git(root, 'add', 'app.txt'); git(root, 'commit', '-qm', 'chore: seed');
  if (gates) fs.writeFileSync(path.join(root, '.rcode', 'gates.json'), JSON.stringify({ gates }));
  if (gates && approve) G.approve(root);
  const { dir } = L.startRun(root, 'run1');
  return { root, dir };
}
const BUILD = { id: 'build', argv: [NODE, '-e', "process.exit(require('fs').existsSync('BROKEN') ? 1 : 0)"], timeout_s: 20, required_for: ['task'] };

function workerDone(dir, id, agent = 'w1') {
  Lease.declareTask(dir, { task_id: id });
  const c = Lease.claim(dir, { task_id: id, agent });
  Lease.report(dir, { task_id: id, agent, nonce: c.nonce, commit_sha: 'x' });
}
const cli = (root, ...args) => {
  const r = spawnSync(NODE, [TOOLS, ...args], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
  return { code: r.status, env: JSON.parse(r.stdout) };
};

test('gates do not run until a human approves the exact gates.json', async () => {
  const { root, dir } = project([BUILD], { approve: false });
  await assert.rejects(G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' }), /not approved/);
  G.approve(root);
  const r = await G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' });
  assert.strictEqual(r.status, 'passed');
  // editing gates.json after approval invalidates it
  fs.writeFileSync(path.join(root, '.rcode', 'gates.json'), JSON.stringify({ gates: [{ ...BUILD, argv: [NODE, '-e', 'process.exit(0)'] }] }));
  await assert.rejects(G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' }), /not approved/);
});

test('P2-03-C01: green gate at current clean HEAD -> grant, task verified', async () => {
  const { root, dir } = project([BUILD]);
  workerDone(dir, 'T1');
  const gate = await G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' });
  assert.strictEqual(gate.status, 'passed');
  assert.strictEqual(gate.exit_code, 0);
  assert.match(gate.evidence_sha256, /^[0-9a-f]{64}$/);
  const g = C.grant(root, dir, 'T1');
  assert.strictEqual(g.granted, true, JSON.stringify(g));
  assert.strictEqual(L.foldRun(dir).tasks.T1.status, 'verified');
});

test('Scenario D: agent reports done, the build fails -> no green evidence, grant refused', async () => {
  const { root, dir } = project([BUILD]);
  fs.writeFileSync(path.join(root, 'BROKEN'), 'x'); git(root, 'add', 'BROKEN'); git(root, 'commit', '-qm', 'fix: oops');
  workerDone(dir, 'T1');
  const gate = await G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' });
  assert.strictEqual(gate.status, 'failed');
  assert.strictEqual(gate.exit_code, 1, 'real non-zero exit code recorded');
  const g = C.grant(root, dir, 'T1');
  assert.strictEqual(g.granted, false);
  assert.match(g.reasons.join(), /failed/);
  assert.strictEqual(L.foldRun(dir).tasks.T1.status, 'reported', 'a report is not completion');
});

test('P2-03-C03: all green but at an OLD sha -> refused as stale', async () => {
  const { root, dir } = project([BUILD]);
  workerDone(dir, 'T1');
  await G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' });
  fs.writeFileSync(path.join(root, 'app.txt'), 'changed\n'); git(root, 'commit', '-qam', 'fix: later change');
  const g = C.grant(root, dir, 'T1');
  assert.strictEqual(g.granted, false);
  assert.match(g.reasons.join(), /stale/);
});

test('dirty working tree -> refused (evidence cannot vouch for uncommitted changes)', async () => {
  const { root, dir } = project([BUILD]);
  workerDone(dir, 'T1');
  fs.writeFileSync(path.join(root, 'app.txt'), 'uncommitted\n');
  await G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' });
  const g = C.grant(root, dir, 'T1');
  assert.strictEqual(g.granted, false);
  assert.match(g.reasons.join(), /dirty/);
});

test('P2-02-C06: tampered evidence file is detected', async () => {
  const { root, dir } = project([BUILD]);
  workerDone(dir, 'T1');
  const gate = await G.runGate(root, dir, { gate_id: 'build', task_id: 'T1' });
  const ev = path.join(root, gate.evidence_path);
  fs.chmodSync(ev, 0o644);
  fs.writeFileSync(ev, fs.readFileSync(ev, 'utf8').replace('"exit_code": 0', '"exit_code": 0 '));
  const g = C.grant(root, dir, 'T1');
  assert.strictEqual(g.granted, false);
  assert.match(g.reasons.join(), /tampered/);
});

test('evidence written for another task/attempt is refused', async () => {
  const { root, dir } = project([BUILD]);
  workerDone(dir, 'T1'); workerDone(dir, 'T2');
  await G.runGate(root, dir, { gate_id: 'build', task_id: 'T2' });
  // forge: copy T2's gate entry onto T1 via the ledger (an agent with file access could try this)
  const f = L.foldRun(dir).tasks.T2.gates.build;
  L.appendEvent(dir, { type: 'gate_recorded', task_id: 'T1', gate_id: 'build', status: 'passed', exit_code: 0, git_head: f.head, tree_dirty: false, evidence_path: f.evidence_path, evidence_sha256: f.evidence_sha256, evidence_valid: true });
  const g = C.grant(root, dir, 'T1');
  assert.strictEqual(g.granted, false);
  assert.match(g.reasons.join(), /another task/);
});

test('P2-03-C04: no configured gates -> unverified, never verified; human acceptance is a distinct state', () => {
  const { root, dir } = project(null);
  workerDone(dir, 'T1');
  const g = C.grant(root, dir, 'T1');
  assert.strictEqual(g.granted, false);
  assert.strictEqual(g.unverified, true);
  C.acceptUnverified(dir, 'T1', { by: 'owner', reason: 'prototype' });
  const t = L.foldRun(dir).tasks.T1;
  assert.strictEqual(t.status, 'verified');
  assert.strictEqual(t.verified.accepted_unverified, true);
  assert.deepStrictEqual(t.verified.evidence, []);
});

test('P2-01-C03: timeout kills the whole process tree and records it', async () => {
  const marker = path.join(os.tmpdir(), `nizam-orphan-${process.pid}`);
  const script = `const {spawn}=require('child_process');const c=spawn(process.execPath,['-e','setTimeout(()=>require("fs").writeFileSync(${JSON.stringify(marker)},"alive"),2500)'],{stdio:'ignore'});setInterval(()=>{},1000)`;
  const { root, dir } = project([{ id: 'slow', argv: [NODE, '-e', script], timeout_s: 1, required_for: ['task'] }]);
  const r = await G.runGate(root, dir, { gate_id: 'slow', task_id: 'T1' });
  assert.strictEqual(r.status, 'timeout');
  await new Promise((res) => setTimeout(res, 3200));
  assert.strictEqual(fs.existsSync(marker), false, 'grandchild must have been killed with the group');
});

test('P2-01-C04: missing binary is unavailable, not passed', async () => {
  const { root, dir } = project([{ id: 'ghost', argv: ['definitely-not-a-real-binary-xyz'], required_for: ['task'] }]);
  const r = await G.runGate(root, dir, { gate_id: 'ghost', task_id: 'T1' });
  assert.strictEqual(r.status, 'unavailable');
  assert.strictEqual(r.exit_code, null);
});

test('P2-01-C06: oversized output keeps a bounded tail and a full artifact hash', async () => {
  const { root, dir } = project([{ id: 'loud', argv: [NODE, '-e', "process.stdout.write('x'.repeat(300000))"], required_for: ['task'] }]);
  const r = await G.runGate(root, dir, { gate_id: 'loud', task_id: 'T1' });
  const rec = JSON.parse(fs.readFileSync(path.join(root, r.evidence_path), 'utf8'));
  assert.ok(rec.tail.length <= 4096);
  assert.strictEqual(rec.output_bytes, 300000);
  assert.ok(rec.output_artifact);
});

test('gate cwd cannot escape the project', async () => {
  const { root, dir } = project([{ id: 'esc', argv: [NODE, '-e', '0'], cwd: '..', required_for: ['task'] }]);
  await assert.rejects(G.runGate(root, dir, { gate_id: 'esc' }), /escapes the project/);
});

test('P1-02: CLI returns one JSON envelope; forged verification events are refused', async () => {
  const { root } = project([BUILD]);
  const bad = cli(root, 'run', 'event', 'run1', 'task_verified', '{"task_id":"T1"}');
  assert.strictEqual(bad.code, 1);
  assert.strictEqual(bad.env.ok, false);
  assert.strictEqual(bad.env.error.code, 'APPROVAL_REQUIRED');
  const forgedGate = cli(root, 'run', 'event', 'run1', 'gate_recorded', '{"task_id":"T1","gate_id":"build","status":"passed","exit_code":0}');
  assert.strictEqual(forgedGate.env.ok, false);
  const st = cli(root, 'run', 'status', 'run1');
  assert.deepStrictEqual(Object.keys(st.env).sort(), ['data', 'error', 'ok', 'schema_version']);
  const none = cli(root, 'run', 'grant', 'run1', 'T1');
  assert.strictEqual(none.env.ok, false);
});

test('M2: two workers, one killed mid-task, recovery, no duplicate verification, gate-granted end to end', async () => {
  const { root, dir } = project([BUILD]);
  Lease.declareTask(dir, { task_id: 'A' });
  Lease.declareTask(dir, { task_id: 'B' });
  const t0 = Date.now();
  const a1 = Lease.claim(dir, { task_id: 'A', agent: 'w1', ttl_s: 1 }, { now: t0 });
  const b1 = Lease.claim(dir, { task_id: 'B', agent: 'w2', ttl_s: 60 }, { now: t0 });
  // w1 dies (never heartbeats). w2 finishes B.
  Lease.report(dir, { task_id: 'B', agent: 'w2', nonce: b1.nonce, commit_sha: 'b' }, { now: t0 + 2000 });
  await G.runGate(root, dir, { gate_id: 'build', task_id: 'B' });
  assert.strictEqual(C.grant(root, dir, 'B').granted, true);
  // recovery: A's lease expired
  const rec = Lease.recover(dir, { now: t0 + 5000 });
  assert.deepStrictEqual(rec.expired.map((e) => e.task_id), ['A']);
  const a2 = Lease.claim(dir, { task_id: 'A', agent: 'w2' }, { now: t0 + 5000, ttl_s: 60 });
  assert.strictEqual(a2.claimed, true);
  assert.strictEqual(a2.attempt, 2);
  assert.throws(() => Lease.report(dir, { task_id: 'A', agent: 'w1', nonce: a1.nonce }, { now: t0 + 5000 }), /no longer held/);
  Lease.report(dir, { task_id: 'A', agent: 'w2', nonce: a2.nonce, commit_sha: 'a' }, { now: Date.now() });
  await G.runGate(root, dir, { gate_id: 'build', task_id: 'A' });
  assert.strictEqual(C.grant(root, dir, 'A').granted, true);
  const s = L.foldRun(dir);
  assert.strictEqual(s.tasks.A.status, 'verified');
  assert.strictEqual(s.tasks.B.status, 'verified');
  assert.strictEqual(s.event_count, L.readEvents(dir).events.length);
  // granting twice does not duplicate
  const before = L.readEvents(dir).events.filter((e) => e.type === 'task_verified').length;
  C.grant(root, dir, 'A');
  assert.strictEqual(L.readEvents(dir).events.filter((e) => e.type === 'task_verified').length, before);
});
