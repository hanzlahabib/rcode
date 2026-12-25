'use strict';
// OPT-12: deterministic SPRINT.md lint, one rule at a time, plus the CLI contract and a run over the real repo plans.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { lintPhaseDir } = require('../rcode/bin/lib/plan-lint.cjs');
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

const task = (id, o = {}) => `<task id="${id}" type="auto">\n<title>${o.title ?? 't'}</title>\n<files>${o.files ?? 'src/a.ts'}</files>\n<action>${o.action ?? 'do it'}</action>\n<verify>\n  <automated>${o.auto ?? 'node --test'}</automated>\n</verify>\n<done>${o.done ?? 'passes'}</done>\n</task>`;
function plan(id, { deps = [], files = ['src/a.ts'], extra = '', wave, tasks, mustHaves = true } = {}) {
  const fm = ['---', `sprint: ${id}`, ...(wave != null ? [`wave: ${wave}`] : []), ...(deps.length ? ['depends_on:', ...deps.map((d) => `  - ${d}`)] : []), ...(files.length ? ['files_modified:', ...files.map((f) => `  - ${f}`)] : []), ...(mustHaves ? ['must_haves:', '  truths: [x]'] : []), extra, '---', ''].filter((l) => l !== '');
  return fm.join('\n') + '\n\n<tasks>\n' + (tasks ?? [task(`${id}.01`)]).join('\n') + '\n</tasks>\n';
}
function phase(plans) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-pl-'));
  const dir = path.join(root, '.planning', 'phases', '9-demo'); fs.mkdirSync(dir, { recursive: true });
  for (const [id, body] of Object.entries(plans)) fs.writeFileSync(path.join(dir, `${id}-SPRINT.md`), body);
  return { root, dir };
}
const rules = (r) => r.errors.map((e) => e.rule).sort();

test('a clean phase passes with no errors', () => {
  const { dir } = phase({ '9.1': plan('9.1', { files: ['a/'] }), '9.2': plan('9.2', { deps: ['9.1'], files: ['b/'] }) });
  const r = lintPhaseDir(dir);
  assert.deepStrictEqual(r.errors, []); assert.strictEqual(r.ok, true); assert.strictEqual(r.plans_checked, 2);
});

test('PL-002: incomplete tasks, placeholders, duplicate and misprefixed ids', () => {
  const { dir } = phase({ '9.1': plan('9.1', { tasks: [task('9.1.01', { files: '', done: '' }), task('9.1.01'), task('8.8.01'), task('9.1.04', { action: '{specific implementation instructions}' })] }) });
  const msgs = lintPhaseDir(dir).errors.map((e) => e.message).join(' | ');
  assert.match(msgs, /missing <files>, <done>/);
  assert.match(msgs, /duplicate task id 9\.1\.01/);
  assert.match(msgs, /does not start with the plan id 9\.1\./);
  assert.match(msgs, /unfilled template placeholder in action/);
});

test('PL-001: a plan with no sprint/plan id', () => {
  const { dir } = phase({ x: '---\nfiles_modified:\n  - a\n---\n<tasks></tasks>\n' });
  assert.ok(rules(lintPhaseDir(dir)).includes('PL-001'));
});

test('PL-003: a dependency cycle and a self-dependency are errors', () => {
  const cyc = lintPhaseDir(phase({ '9.1': plan('9.1', { deps: ['9.2'] }), '9.2': plan('9.2', { deps: ['9.1'] }) }).dir);
  assert.ok(rules(cyc).includes('PL-003')); assert.match(cyc.errors.find((e) => e.rule === 'PL-003').message, /cycle/i);
  assert.ok(rules(lintPhaseDir(phase({ '9.1': plan('9.1', { deps: ['9.1'] }) }).dir)).includes('PL-003'));
});

test('PL-004: an explicit wave that is not after its dependency', () => {
  const r = lintPhaseDir(phase({ '9.1': plan('9.1', { wave: 2, files: ['a/'] }), '9.2': plan('9.2', { deps: ['9.1'], wave: 2, files: ['b/'] }) }).dir);
  assert.ok(rules(r).includes('PL-004'));
  assert.strictEqual(lintPhaseDir(phase({ '9.1': plan('9.1', { wave: 1, files: ['a/'] }), '9.2': plan('9.2', { deps: ['9.1'], wave: 2, files: ['b/'] }) }).dir).ok, true);
});

test('PL-005: an aggregator must depend on every other plan, transitively', () => {
  const bad = lintPhaseDir(phase({ '9.1': plan('9.1', { files: ['a/'] }), '9.2': plan('9.2', { files: ['b/'] }), '9.3': plan('9.3', { deps: ['9.1'], files: ['c/'], extra: 'aggregator: true' }) }).dir);
  assert.match(bad.errors.find((e) => e.rule === 'PL-005').message, /9\.2/);
  const good = lintPhaseDir(phase({ '9.1': plan('9.1', { files: ['a/'] }), '9.2': plan('9.2', { deps: ['9.1'], files: ['b/'] }), '9.3': plan('9.3', { deps: ['9.2'], files: ['c/'], extra: 'aggregator: true' }) }).dir);
  assert.ok(!rules(good).includes('PL-005'), 'transitive dependency counts');
});

test('PL-006: parallel plans claiming the same file collide; ordering or disjoint files do not', () => {
  const collide = lintPhaseDir(phase({ '9.1': plan('9.1', { files: ['src/x.ts'] }), '9.2': plan('9.2', { files: ['src/x.ts'] }) }).dir);
  assert.match(collide.errors.find((e) => e.rule === 'PL-006').message, /src\/x\.ts/);
  assert.ok(rules(lintPhaseDir(phase({ '9.1': plan('9.1', { files: ['src/'] }), '9.2': plan('9.2', { files: ['src/y/z.ts'] }) }).dir)).includes('PL-006'), 'directory contains file');
  assert.ok(!rules(lintPhaseDir(phase({ '9.1': plan('9.1', { files: ['src/x.ts'] }), '9.2': plan('9.2', { deps: ['9.1'], files: ['src/x.ts'] }) }).dir)).includes('PL-006'), 'ordered');
  assert.ok(!rules(lintPhaseDir(phase({ '9.1': plan('9.1', { files: ['a/x.ts'] }), '9.2': plan('9.2', { files: ['b/x.ts'] }) }).dir)).includes('PL-006'), 'disjoint');
});

test('warnings: external dependency, empty files, no must_haves, legacy stories', () => {
  const legacy = '---\nsprint: 9.3\nfiles_modified:\n  - c/\n---\n### Story 9.3.01 — x\n';
  const r = lintPhaseDir(phase({ '9.1': plan('9.1', { deps: ['3.2'], files: [], mustHaves: false }), '9.3': legacy }).dir);
  assert.deepStrictEqual(r.warnings.map((w) => w.rule).sort(), ['PW-001', 'PW-002', 'PW-003', 'PW-003', 'PW-004'], 'PW-003 fires for both plans: the legacy one has no must_haves either');
  assert.strictEqual(r.ok, true, 'warnings never fail the gate');
});

test('an empty phase directory is reported, not crashed on', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-pl-')); const r = lintPhaseDir(dir);
  assert.strictEqual(r.ok, false); assert.strictEqual(r.errors[0].rule, 'PL-000');
});

test('CLI: plan lint exits 1 with JSON on errors, 0 when clean, and finds the phase by number', () => {
  const { root } = phase({ '9.1': plan('9.1', { files: ['a/'] }), '9.2': plan('9.2', { deps: ['9.1'], files: ['b/'] }) });
  fs.mkdirSync(path.join(root, '.rcode'));
  const run = (...a) => spawnSync(process.execPath, [TOOLS, 'plan', 'lint', ...a], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
  const ok = run('9'); assert.strictEqual(ok.status, 0, ok.stderr); assert.strictEqual(JSON.parse(ok.stdout).ok, true);
  const missing = run('77'); assert.strictEqual(missing.status, 1); assert.match(JSON.parse(missing.stdout).errors[0].message, /phase not found/);
  fs.writeFileSync(path.join(root, '.planning', 'phases', '9-demo', '9.3-SPRINT.md'), plan('9.3', { files: ['a/'] }));
  const bad = run('9'); assert.strictEqual(bad.status, 1); assert.ok(JSON.parse(bad.stdout).errors.some((e) => e.rule === 'PL-006'));
});

test('the lint is read-only and survives every real plan in this repo (no crash, structured output)', () => {
  const root = path.join(__dirname, '..', '.planning', 'phases');
  if (!fs.existsSync(root)) return;
  let plans = 0;
  for (const d of fs.readdirSync(root)) {
    const full = path.join(root, d); if (!fs.statSync(full).isDirectory()) continue;
    const before = fs.readdirSync(full).join();
    const r = lintPhaseDir(full);
    assert.ok(Array.isArray(r.errors) && Array.isArray(r.warnings), d);
    assert.strictEqual(fs.readdirSync(full).join(), before);
    plans += r.plans_checked;
  }
  assert.ok(plans > 0);
});

test('the plan workflow runs `plan lint` before spawning the sprint-checker and gates on its errors', () => {
  const t = fs.readFileSync(path.join(__dirname, '..', 'rcode', 'workflows', 'plan', 'steps', '06-checker-revision.md'), 'utf8');
  const lintAt = t.indexOf('plan lint'); const spawnAt = t.indexOf('## 10. Spawn rcode-sprint-checker Agent');
  assert.ok(lintAt > -1 && lintAt < spawnAt, 'lint comes first');
  assert.match(t, /Exit 1 \(errors\):\*\* do NOT spawn the checker/);
});
