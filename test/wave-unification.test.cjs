'use strict';
// P1-04: one wave algorithm behind both `init execute` and `phase-plan-index`.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const S = require('../rcode/bin/lib/scheduler.cjs');

function project(plans) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-wu-'));
  fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, '.rcode', 'state.json'), JSON.stringify({ schema_version: 2, project: 'fx', phases: [{ number: '7', name: 'p', status: 'planned' }] }));
  const dir = path.join(root, '.planning', 'phases', '7-demo'); fs.mkdirSync(dir, { recursive: true });
  for (const [id, deps] of Object.entries(plans)) {
    const fm = ['---', `sprint: ${id}`, `plan: ${id}`, ...(deps.length ? ['depends_on:', ...deps.map((d) => `  - ${d}`)] : []), '---', '', '## Stories', '', `### Story ${id}.01 — x`, '<automated>ok</automated>', ''];
    fs.writeFileSync(path.join(dir, `${id}-SPRINT.md`), fm.join('\n'));
  }
  return root;
}
const tools = (root, ...a) => { const r = spawnSync(process.execPath, [TOOLS, ...a], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const initWaves = (root) => { const j = JSON.parse(tools(root, 'init', 'execute', '7').out); return Object.fromEntries(j.plans.map((p) => [p.plan, p.wave])); };
const indexWaves = (root) => { const j = JSON.parse(tools(root, 'phase-plan-index', '7').out); return Object.fromEntries(j.plans.map((p) => [p.id, p.wave])); };

test('assignWaves: external deps are ignored and reported; cycles throw', () => {
  const r = S.assignWaves([{ id: 'a', depends_on: ['EARLIER-PHASE'] }, { id: 'b', depends_on: ['a'] }]);
  assert.deepStrictEqual(r.wave, { a: 0, b: 1 });
  assert.deepStrictEqual(r.unknown_deps, [{ id: 'a', dep: 'EARLIER-PHASE' }]);
  assert.throws(() => S.assignWaves([{ id: 'a', depends_on: ['b'] }, { id: 'b', depends_on: ['a'] }]), /cycle/i);
});

test('acyclic input: both commands agree (init is 0-based, index is 1-based)', () => {
  const root = project({ '7.1': [], '7.2': ['7.1'], '7.3': ['7.1'], '7.4': ['7.2', '7.3'] });
  const a = initWaves(root); const b = indexWaves(root);
  for (const id of Object.keys(a)) assert.strictEqual(a[id] + 1, b[id], `${id}: init ${a[id]} vs index ${b[id]}`);
  assert.deepStrictEqual(a, { '7.1': 0, '7.2': 1, '7.3': 1, '7.4': 2 });
});

test('regression: a dependent plan is never in the same wave as its dependency, whatever the file order', () => {
  // Sorted order puts 7.1 (which depends on 7.9) before 7.9: the old in-pass assignment placed both in wave 0.
  const root = project({ '7.1': ['7.9'], '7.9': [] });
  const a = initWaves(root);
  assert.ok(a['7.1'] > a['7.9'], JSON.stringify(a));
});

test('a dependency cycle is a hard error in BOTH commands (no silent wave 0 / wave 1)', () => {
  const root = project({ '7.1': ['7.2'], '7.2': ['7.1'], '7.3': [] });
  for (const args of [['init', 'execute', '7'], ['phase-plan-index', '7']]) {
    const r = tools(root, ...args);
    assert.notStrictEqual(r.code, 0, args.join(' '));
    assert.match(r.err, /cycle/i);
  }
});

test('a dependency on a plan from another phase is external, not an error', () => {
  const root = project({ '7.1': ['3.2'], '7.2': ['7.1'] });
  assert.deepStrictEqual(initWaves(root), { '7.1': 0, '7.2': 1 });
  assert.strictEqual(tools(root, 'phase-plan-index', '7').code, 0);
});

test('OPT-03: init execute carries advisory route facts and does not change the plan list or waves', () => {
  const root = project({ '7.1': [], '7.2': ['7.1'] });
  const dir = path.join(root, '.planning', 'phases', '7-demo');
  fs.writeFileSync(path.join(dir, '7.1-SPRINT.md'), ['---', 'sprint: 7.1', 'plan: 7.1', 'files_modified:', '  - src/auth/login.ts', '---', '', '### Story 7.1.01 — x', ''].join('\n'));
  const j = JSON.parse(tools(root, 'init', 'execute', '7').out);
  assert.strictEqual(j.route_advice.advisory, true);
  assert.strictEqual(j.route_advice.level, 'L3');
  assert.ok(j.route_advice.risk_signals.includes('risk:auth'));
  assert.deepStrictEqual(Object.fromEntries(j.plans.map((p) => [p.plan, p.wave])), { '7.1': 0, '7.2': 1 });
});

test('OPT-03: with no declared files the advice is conservative (unknown scope), never trivial', () => {
  const j = JSON.parse(tools(project({ '7.1': [] }), 'init', 'execute', '7').out);
  assert.ok(['L2', 'L3'].includes(j.route_advice.level));
  assert.ok(j.route_advice.risk_signals.includes('unknown-scope'));
});
