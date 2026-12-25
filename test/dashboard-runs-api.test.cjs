'use strict';
// P3-04: dashboard reads the ledger, read-only, without leaking evidence contents.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PKG = path.join(__dirname, '..');
const { handleApiRuns } = require('../server/lib/api.js');
const L = require('../rcode/bin/lib/run-ledger.cjs');
const Lease = require('../rcode/bin/lib/run-lease.cjs');

function call(root, runId) {
  let code; let body;
  handleApiRuns({}, { writeHead: (c) => { code = c; }, end: (b) => { body = JSON.parse(b); } }, root, PKG, runId);
  return { code, body };
}
const proj = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-dr-'));

test('no runs -> empty list; one run shows counts and halt state', () => {
  const root = proj();
  assert.deepStrictEqual(call(root, null).body.runs, []);
  const { dir } = L.startRun(root, 'r1');
  Lease.declareTask(dir, { task_id: 'A' }); Lease.declareTask(dir, { task_id: 'B' });
  const a = Lease.claim(dir, { task_id: 'A', agent: 'w' }); Lease.report(dir, { task_id: 'A', agent: 'w', nonce: a.nonce });
  Lease.halt(dir, { reason: 'incident' });
  const list = call(root, null).body.runs;
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].status, 'halted');
  assert.deepStrictEqual(list[0].counts, { reported: 1, ready: 1 });
});

test('run detail distinguishes reported from verified and never includes evidence contents or tails', () => {
  const root = proj();
  const { dir } = L.startRun(root, 'r1');
  Lease.declareTask(dir, { task_id: 'A' });
  L.appendEvent(dir, { type: 'gate_recorded', task_id: 'A', gate_id: 'build', status: 'passed', exit_code: 0, git_head: 'h', tree_dirty: false, evidence_path: '.rcode/evidence/r1/x.json', evidence_sha256: 'f'.repeat(64) });
  L.appendEvent(dir, { type: 'task_verified', task_id: 'A', evidence: [{ gate_id: 'build', evidence_sha256: 'f'.repeat(64) }] });
  const d = call(root, 'r1');
  assert.strictEqual(d.code, 200);
  const t = d.body.tasks[0];
  assert.strictEqual(t.status, 'verified');
  assert.deepStrictEqual(t.verified.gates, ['build']);
  const json = JSON.stringify(d.body);
  assert.ok(!json.includes('f'.repeat(64)) && !json.includes('evidence_path') && !json.includes('.rcode/evidence'));
});

test('invalid ids are 400, unknown runs 404 (no path traversal)', () => {
  const root = proj();
  assert.strictEqual(call(root, '../../etc').code, 400);
  assert.strictEqual(call(root, 'nope').code, 404);
});

test('the dashboard stays GET/HEAD only (no write endpoint added)', () => {
  const src = fs.readFileSync(path.join(PKG, 'server', 'dashboard.js'), 'utf8');
  assert.match(src, /method !== 'GET' && method !== 'HEAD'/);
  assert.ok(!/api\/runs[^\n]*(POST|PUT|DELETE)/.test(src));
});
