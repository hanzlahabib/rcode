'use strict';
// P0-02: completion must be evidenced (or explicitly unverified), on every path.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

function project(status = 'executed') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-guard-'));
  fs.mkdirSync(path.join(root, '.rcode'), { recursive: true });
  fs.mkdirSync(path.join(root, '.planning', 'phases', '1-demo'), { recursive: true });
  fs.writeFileSync(path.join(root, '.rcode', 'state.json'), JSON.stringify({
    schema_version: 2, project: 'fx', phases: [{ number: '1', name: 'demo', status }, { number: '2', name: 'next', status: 'planned' }],
  }));
  return root;
}
function tools(root, args) {
  const r = spawnSync(process.execPath, [TOOLS, ...args], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const stateOf = (root) => JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'state.json'), 'utf8'));
const verification = (root, fm) => fs.writeFileSync(
  path.join(root, '.planning', 'phases', '1-demo', '1-VERIFICATION.md'), `---\n${fm}\n---\nbody\n`);

for (const [name, args] of [
  ['phase complete', ['phase', 'complete', '1']],
  ['phase set-status complete', ['phase', 'set-status', '1', 'complete']],
  ['state complete-phase', ['state', 'complete-phase', '--phase', '1']],
]) {
  test(`P0-02-C01/C05: ${name} without VERIFICATION is refused`, () => {
    const root = project();
    const r = tools(root, args);
    assert.notStrictEqual(r.code, 0);
    assert.match(r.err + r.out, /VERIFICATION|Refusing/);
    assert.strictEqual(stateOf(root).phases[0].status, 'executed');
  });

  test(`P0-02-C02: ${name} with failed verification is refused`, () => {
    const root = project();
    verification(root, 'status: gaps_found\nfalsification: upheld');
    assert.notStrictEqual(tools(root, args).code, 0);
    assert.strictEqual(stateOf(root).phases[0].status, 'executed');
  });

  test(`${name}: passed but no falsification stamp is refused`, () => {
    const root = project();
    verification(root, 'status: passed');
    assert.notStrictEqual(tools(root, args).code, 0);
  });

  test(`${name}: passed + falsification upheld is accepted`, () => {
    const root = project();
    verification(root, 'status: passed\nfalsification: upheld');
    const r = tools(root, args);
    assert.strictEqual(r.code, 0, r.err);
    assert.strictEqual(stateOf(root).phases[0].status, 'complete');
    assert.strictEqual(stateOf(root).phases[0].unverified, undefined);
  });
}

test('P0-02-C04: --unverified completes but is recorded unverified:true', () => {
  const root = project();
  const r = tools(root, ['phase', 'complete', '1', '--unverified']);
  assert.strictEqual(r.code, 0, r.err);
  const p = stateOf(root).phases[0];
  assert.strictEqual(p.status, 'complete');
  assert.strictEqual(p.unverified, true);
});

test('P0-02-C06: legacy already-complete phase is untouched by the guard', () => {
  const root = project('complete');
  const r = tools(root, ['phase', 'complete', '1']);
  assert.strictEqual(r.code, 0, r.err);
});

test('complete -> planned is rejected without --force', () => {
  const root = project('complete');
  assert.notStrictEqual(tools(root, ['phase', 'set-status', '1', 'planned']).code, 0);
  assert.strictEqual(tools(root, ['phase', 'set-status', '1', 'planned', '--force']).code, 0);
});

test('config workflow.completion_guard: off disables the guard', () => {
  const root = project();
  fs.writeFileSync(path.join(root, '.rcode', 'config.yaml'), 'workflow:\n  completion_guard: off\n');
  assert.strictEqual(tools(root, ['phase', 'complete', '1']).code, 0);
});
