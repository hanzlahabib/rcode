'use strict';
// P1-05: shadow comparison records agreement/divergence, never blocks, never completes anything.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const shadow = require('../rcode/bin/lib/shadow.cjs');

function project(plans, done = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-sh-'));
  fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, '.rcode', 'state.json'), JSON.stringify({ schema_version: 2, project: 'fx', phases: [{ number: '7', name: 'p', status: 'executing' }] }));
  const dir = path.join(root, '.planning', 'phases', '7-demo'); fs.mkdirSync(dir, { recursive: true });
  for (const [id, { deps = [], files = [] }] of Object.entries(plans)) {
    fs.writeFileSync(path.join(dir, `${id}-SPRINT.md`), ['---', `sprint: ${id}`, `plan: ${id}`, ...(deps.length ? ['depends_on:', ...deps.map((d) => `  - ${d}`)] : []), ...(files.length ? ['files_modified:', ...files.map((f) => `  - ${f}`)] : []), '---', '', '### Story x — y', ''].join('\n'));
    if (done.includes(id)) fs.writeFileSync(path.join(dir, `${id}-SUMMARY.md`), 'done\n');
  }
  return root;
}
const run = (root, ...a) => { const r = spawnSync(process.execPath, [TOOLS, ...a], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' }); return { code: r.status, j: r.stdout ? JSON.parse(r.stdout) : null, err: r.stderr }; };
const PLANS = { '7.1': { files: ['a/'] }, '7.2': { files: ['b/'] }, '7.3': { deps: ['7.1', '7.2'], files: ['c/'] } };

test('agreement: orchestrator and scheduler start the same independent plans', () => {
  const root = project(PLANS);
  const r = run(root, 'shadow', 'compare', '7', '--actual=7.1,7.2');
  assert.strictEqual(r.code, 0); assert.strictEqual(r.j.agree, true); assert.strictEqual(r.j.recorded, true);
  assert.deepStrictEqual(r.j.would_admit, ['7.1', '7.2']);
});

test('disagreement: orchestrator starts a plan whose dependencies are not done -> recorded with the scheduler reason, no action taken', () => {
  const root = project(PLANS);
  const r = run(root, 'shadow', 'compare', '7', '--actual=7.1,7.3');
  assert.strictEqual(r.code, 0);
  assert.strictEqual(r.j.agree, false);
  assert.deepStrictEqual(r.j.only_orchestrator, ['7.3']);
  assert.deepStrictEqual(r.j.only_scheduler, ['7.2']);
  assert.match(r.j.scheduler_reasons['7.3'], /waiting on/);
  // no behaviour change: nothing but the shadow log was written
  assert.ok(!fs.existsSync(path.join(root, '.rcode', 'runs')));
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'state.json'), 'utf8')).phases[0].status, 'executing');
});

test('plans with a SUMMARY count as done, unblocking dependents', () => {
  const root = project(PLANS, ['7.1', '7.2']);
  assert.deepStrictEqual(run(root, 'shadow', 'compare', '7', '--actual=7.3').j.would_admit, ['7.3']);
});

test('overlapping file claims: the scheduler would serialise what the orchestrator parallelised', () => {
  const root = project({ '7.1': { files: ['src/'] }, '7.2': { files: ['src/x.ts'] } });
  const r = run(root, 'shadow', 'compare', '7', '--actual=7.1,7.2');
  assert.strictEqual(r.j.agree, false);
  assert.match(r.j.scheduler_reasons['7.2'] || r.j.scheduler_reasons['7.1'], /overlaps/);
});

test('shadow failure (unknown phase) exits 0, reports ok:false, records an error, and completes nothing', () => {
  const root = project(PLANS);
  const r = run(root, 'shadow', 'compare', '999', '--actual=7.1');
  assert.strictEqual(r.code, 0);
  assert.strictEqual(r.j.ok, false);
  assert.strictEqual(shadow.report(root).errors, 1);
  assert.ok(!fs.existsSync(path.join(root, '.rcode', 'runs')));
});

test('a logging failure is visible (recorded:false), never silently treated as success', () => {
  const root = project(PLANS);
  fs.writeFileSync(path.join(root, '.rcode', 'shadow'), 'a file where the directory should be');
  const r = run(root, 'shadow', 'compare', '7', '--actual=7.1,7.2');
  assert.strictEqual(r.code, 0);
  assert.strictEqual(r.j.recorded, false);
  assert.ok(r.j.error);
});

test('report aggregates agreement, divergence and errors for a divergence report after N phases', () => {
  const root = project(PLANS);
  run(root, 'shadow', 'compare', '7', '--actual=7.1,7.2');
  run(root, 'shadow', 'compare', '7', '--actual=7.1,7.2');
  run(root, 'shadow', 'compare', '7', '--actual=7.3');
  run(root, 'shadow', 'compare', '999');
  const rep = run(root, 'shadow', 'report').j;
  assert.deepStrictEqual([rep.comparisons, rep.agreed, rep.diverged, rep.errors], [3, 2, 1, 1]);
  assert.strictEqual(rep.recent_divergences.length, 1);
});
