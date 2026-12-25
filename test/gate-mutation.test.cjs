'use strict';
// P2-06: the honest-gate check. A gate must be able to fail; a gate that still passes on a broken tree is vacuous.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const G = require('../rcode/bin/lib/gate-runner.cjs');
const { mutationCheck } = require('../rcode/bin/lib/gate-mutation.cjs');

function project(gates) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-gm-')));
  const sh = (...a) => spawnSync('git', a, { cwd: root });
  sh('init', '-q'); sh('config', 'user.email', 't@t'); sh('config', 'user.name', 't');
  fs.mkdirSync(path.join(root, '.rcode')); fs.writeFileSync(path.join(root, '.gitignore'), '.rcode/\n');
  fs.writeFileSync(path.join(root, 'app.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(root, 'check.js'), "require('./app.js');\n");
  sh('add', '-A'); sh('commit', '-qm', 'init');
  fs.writeFileSync(path.join(root, '.rcode', 'gates.json'), JSON.stringify({ gates }));
  G.approve(root);
  const runDir = path.join(root, '.rcode', 'runs', 'r1'); fs.mkdirSync(runDir, { recursive: true });
  return { root, runDir };
}
const node = process.execPath;

test('an honest gate (really loads the code) is detected as honest and the file is restored byte-for-byte', async () => {
  const { root, runDir } = project([{ id: 'load', argv: [node, 'check.js'], cwd: '.', timeout_s: 30 }]);
  const before = fs.readFileSync(path.join(root, 'app.js'));
  const r = await mutationCheck(root, runDir, { gate_id: 'load', file: 'app.js', append: '\nthrow new Error("boom");\n' });
  assert.strictEqual(r.verdict, 'honest');
  assert.deepStrictEqual([r.clean_status, r.mutated_status], ['passed', 'failed']);
  assert.ok(fs.readFileSync(path.join(root, 'app.js')).equals(before));
});

test('a vacuous gate (always exits 0) is reported vacuous: it waves a broken tree through', async () => {
  const { root, runDir } = project([{ id: 'noop', argv: [node, '-e', 'process.exit(0)'], cwd: '.', timeout_s: 30 }]);
  const r = await mutationCheck(root, runDir, { gate_id: 'noop', file: 'app.js', append: '\nthrow new Error("boom");\n' });
  assert.strictEqual(r.verdict, 'vacuous');
  assert.strictEqual(r.mutated_status, 'passed');
});

test('a gate that already fails on the clean tree is not-applicable, and nothing is mutated', async () => {
  const { root, runDir } = project([{ id: 'red', argv: [node, '-e', 'process.exit(3)'], cwd: '.', timeout_s: 30 }]);
  const r = await mutationCheck(root, runDir, { gate_id: 'red', file: 'app.js', append: '\n//x\n' });
  assert.strictEqual(r.verdict, 'not-applicable');
  assert.strictEqual(r.mutated_status, null);
});

test('find/replace breaks work, and a missing target text, an escaping path or a no-op break are refused', async () => {
  const { root, runDir } = project([{ id: 'load', argv: [node, 'check.js'], cwd: '.', timeout_s: 30 }]);
  const ok = await mutationCheck(root, runDir, { gate_id: 'load', file: 'app.js', find: 'module.exports = 1;', replace: 'syntax error here' });
  assert.strictEqual(ok.verdict, 'honest');
  await assert.rejects(() => mutationCheck(root, runDir, { gate_id: 'load', file: 'app.js', find: 'not present', replace: 'x' }), /not found/);
  await assert.rejects(() => mutationCheck(root, runDir, { gate_id: 'load', file: '../outside.js', append: 'x' }), /inside the project/);
  await assert.rejects(() => mutationCheck(root, runDir, { gate_id: 'load', file: 'app.js', append: '' }), /did not change/);
  assert.strictEqual(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), 'module.exports = 1;\n');
});

test('the file is restored even when the gate runner throws mid-check', async () => {
  const { root, runDir } = project([{ id: 'load', argv: [node, 'check.js'], cwd: '.', timeout_s: 30 }]);
  // Make the second run throw by un-approving the gates after the clean run begins: simplest is an unknown gate on re-run.
  const real = G.runGate; let n = 0;
  G.runGate = async (...a) => { if (++n === 2) throw new Error('runner exploded'); return real(...a); };
  try { await assert.rejects(() => mutationCheck(root, runDir, { gate_id: 'load', file: 'app.js', append: '\nthrow 1;\n' }), /runner exploded/); }
  finally { G.runGate = real; }
  assert.strictEqual(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), 'module.exports = 1;\n');
});

test('the CLI verb: an honest gate exits ok, a vacuous one returns GATE_VACUOUS, and the file is untouched', () => {
  const { root } = project([{ id: 'load', argv: [node, 'check.js'], cwd: '.', timeout_s: 30 }, { id: 'noop', argv: [node, '-e', 'process.exit(0)'], cwd: '.', timeout_s: 30 }]);
  // rcode-tools resolves the project from its own install location, so run the tool from inside the fixture.
  fs.cpSync(path.join(__dirname, '..', 'rcode', 'bin'), path.join(root, '.rcode', 'bin'), { recursive: true });
  const T = path.join(root, '.rcode', 'bin', 'rcode-tools.cjs');
  const run = (...a) => JSON.parse(spawnSync(node, [T, ...a], { cwd: root, encoding: 'utf8' }).stdout);
  const rid = run('run', 'start').data.run_id;
  const args = (g) => ['gate', 'mutation-check', g, '--run', rid, '--file', 'app.js', '--append', '\nthrow new Error("x");\n'];
  const honest = run(...args('load'));
  assert.strictEqual(honest.ok, true); assert.strictEqual(honest.data.verdict, 'honest');
  const vacuous = run(...args('noop'));
  assert.strictEqual(vacuous.ok, false); assert.strictEqual(vacuous.error.code, 'GATE_VACUOUS');
  assert.strictEqual(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), 'module.exports = 1;\n');
  assert.strictEqual(run('gate', 'mutation-check', 'load', '--run', rid).error.code, 'INVALID_INPUT');
});
