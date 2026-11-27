'use strict';
// P0-03: writer/reader agree on one canonical location; stale handoffs are rejected.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const HOOKS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-hooks.cjs');
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });

function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-handoff-'));
  git(root, 'init', '-q'); git(root, 'symbolic-ref', 'HEAD', 'refs/heads/feat/a');
  git(root, 'config', 'user.email', 't@e.t'); git(root, 'config', 'user.name', 'T'); git(root, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, '.rcode', 'state.json'), JSON.stringify({ schema_version: 2, project: 'fx', phases: [] }));
  fs.writeFileSync(path.join(root, 'f'), '1'); git(root, 'add', 'f'); git(root, 'commit', '-qm', 'chore: seed');
  return root;
}
const tools = (root, ...a) => JSON.parse(spawnSync(process.execPath, [TOOLS, ...a],
  { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' }).stdout);

test('P0-03-C01: pause-work file (stamped) is found by the resolver', () => {
  const root = repo();
  fs.writeFileSync(path.join(root, '.rcode', 'HANDOFF.json'), JSON.stringify({ project: 'fx', next_action: 'x' }));
  const st = tools(root, 'session-handoff', 'stamp');
  assert.strictEqual(st.stamped.branch, 'feat/a');
  const r = tools(root, 'session-handoff', 'resolve');
  assert.strictEqual(r.found, true);
  assert.strictEqual(r.path, path.join('.rcode', 'HANDOFF.json'));
  assert.strictEqual(r.stale_rejected, false);
});

test('P0-03-C02: legacy .planning/HANDOFF.json still read, original kept, warned', () => {
  const root = repo();
  fs.mkdirSync(path.join(root, '.planning'));
  fs.writeFileSync(path.join(root, '.planning', 'HANDOFF.json'), JSON.stringify({ next_action: 'y' }));
  const r = tools(root, 'session-handoff', 'resolve');
  assert.strictEqual(r.kind, 'legacy');
  assert.ok(r.warnings.some((w) => /legacy/.test(w)));
  assert.ok(fs.existsSync(path.join(root, '.planning', 'HANDOFF.json')));
});

test('P0-03-C03/C04: other branch is stale; moved HEAD warns', () => {
  const root = repo();
  fs.writeFileSync(path.join(root, '.rcode', 'HANDOFF.json'), JSON.stringify({ project: 'fx', branch: 'feat/other', head_sha: 'a'.repeat(40) }));
  const r = tools(root, 'session-handoff', 'resolve');
  assert.strictEqual(r.stale_rejected, true);
  assert.ok(r.stale.some((s) => /branch mismatch/.test(s)));
  assert.ok(r.warnings.some((w) => /HEAD moved/.test(w)));
});

test('P0-03-C05: truncated handoff falls through to the next source', () => {
  const root = repo();
  fs.writeFileSync(path.join(root, '.rcode', 'HANDOFF.json'), '{"project": "fx", ');
  fs.writeFileSync(path.join(root, '.rcode', 'HANDOFF.precompact.json'), JSON.stringify({ project: 'fx' }));
  const r = tools(root, 'session-handoff', 'resolve');
  assert.strictEqual(r.kind, 'pre-compact');
  assert.ok(r.warnings.some((w) => /truncated/.test(w)));
});

test('P0-03-C06: other project identity is stale', () => {
  const root = repo();
  fs.writeFileSync(path.join(root, '.rcode', 'HANDOFF.json'), JSON.stringify({ project: 'someone-else' }));
  assert.strictEqual(tools(root, 'session-handoff', 'resolve').stale_rejected, true);
});

test('pre-compact hook writes a DISTINCT file and does not clobber pause-work', () => {
  const root = repo();
  const rich = JSON.stringify({ project: 'fx', next_action: 'keep me' });
  fs.writeFileSync(path.join(root, '.rcode', 'HANDOFF.json'), rich);
  spawnSync(process.execPath, [HOOKS, 'pre-compact'], { cwd: root, input: '{}', encoding: 'utf8' });
  assert.strictEqual(fs.readFileSync(path.join(root, '.rcode', 'HANDOFF.json'), 'utf8'), rich);
  const pc = JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'HANDOFF.precompact.json'), 'utf8'));
  assert.strictEqual(pc.branch, 'feat/a');
  assert.ok(pc.head_sha);
});

test('regression: the unrelated skill-to-skill `handoff write|read` command still works', () => {
  const root = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-home-'));
  const run = (...a) => JSON.parse(spawnSync(process.execPath, [TOOLS, ...a],
    { env: { ...process.env, RCODE_PROJECT_ROOT: root, HOME: home, USERPROFILE: home }, encoding: 'utf8' }).stdout);
  const w = run('handoff', 'write', '--from', 'plan', '--to', 'execute', '--phase', '3');
  assert.strictEqual(w.ok, true);
  assert.strictEqual(run('handoff', 'read').error, undefined, 'read is dispatched to the original command');
});
