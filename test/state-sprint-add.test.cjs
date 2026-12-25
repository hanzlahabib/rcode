'use strict';
/**
 * FIXLIST #8 — sprint add accepts unpadded / zero-padded / name phase refs
 * and hints state sync when the phase is missing.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

function fixture(phases) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rcode-sprint-add-'));
  fs.mkdirSync(path.join(root, '.rcode'), { recursive: true });
  fs.writeFileSync(path.join(root, '.rcode', 'state.json'), JSON.stringify({
    schema_version: 2,
    project: 'sprint-add-fixture',
    phases,
  }));
  return root;
}

function run(root, ...args) {
  return spawnSync(process.execPath, [TOOLS, 'state', ...args], {
    env: { ...process.env, RCODE_PROJECT_ROOT: root },
    encoding: 'utf8',
  });
}

test('sprint add: --phase 01 matches number:1 (leading-zero normalize)', () => {
  const root = fixture([{ number: 1, name: 'Setup Auth', status: 'planned', sprints: [] }]);
  const r = run(root, 'sprint', 'add', '--phase', '01', '--goal', 'First sprint');
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
  const state = JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'state.json'), 'utf8'));
  assert.strictEqual(state.phases[0].sprints.length, 1);
  assert.strictEqual(state.phases[0].sprints[0].id, '1.1');
});

test('sprint add: --phase by name works', () => {
  const root = fixture([{ number: 2, name: 'Payments', status: 'planned', sprints: [] }]);
  const r = run(root, 'sprint', 'add', '--phase', 'Payments', '--goal', 'Card flow');
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
  const state = JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'state.json'), 'utf8'));
  assert.strictEqual(state.phases[0].sprints[0].goal, 'Card flow');
});

test('sprint add: missing phase hints state sync', () => {
  const root = fixture([{ number: 1, name: 'Only', status: 'planned', sprints: [] }]);
  const r = run(root, 'sprint', 'add', '--phase', '99', '--goal', 'Nope');
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /state sync|\/rcode-update/);
});
