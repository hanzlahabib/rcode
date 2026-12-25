'use strict';
// P0-01: read-modify-write on state.json must be one critical section.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-state-'));
  fs.mkdirSync(path.join(root, '.rcode'), { recursive: true });
  fs.writeFileSync(path.join(root, '.rcode', 'state.json'),
    JSON.stringify({ schema_version: 2, project: 'fx', phases: [], blockers: [] }, null, 2));
  return root;
}

function run(root, args) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [TOOLS, ...args], {
      env: { ...process.env, RCODE_PROJECT_ROOT: root }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, err }));
  });
}

test('P0-01-C01: 12 parallel add-blocker all persist, 5 rounds', async () => {
  for (let round = 0; round < 5; round++) {
    const root = fixture();
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => run(root, ['state', 'add-blocker', `blocker-${i}`])));
    assert.deepStrictEqual(results.map((r) => r.code), Array(12).fill(0), results.map((r) => r.err).join('\n'));
    const st = JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'state.json'), 'utf8'));
    assert.strictEqual(st.blockers.length, 12, `round ${round}: ${st.blockers.length}/12 persisted`);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('P0-01-C02: stale lock from a dead pid is recovered and write succeeds', async () => {
  const root = fixture();
  const lock = path.join(root, '.rcode', 'state.json.lock');
  fs.writeFileSync(lock, JSON.stringify({ pid: 2147483646, nonce: 'dead', ts: 1 }));
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(lock, old, old);
  const r = await run(root, ['state', 'add-blocker', 'after-stale']);
  assert.strictEqual(r.code, 0, r.err);
  const st = JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'state.json'), 'utf8'));
  assert.deepStrictEqual(st.blockers.length, 1);
  assert.ok(!fs.existsSync(lock), 'lock released');
  fs.rmSync(root, { recursive: true, force: true });
});

test('P0-01-C03: release never deletes a lock owned by someone else (nonce)', () => {
  const root = fixture();
  const statePath = path.join(root, '.rcode', 'state.json');
  const { withStateLock } = require('../rcode/bin/lib/state-io.cjs');
  const lock = statePath + '.lock';
  withStateLock(statePath, () => {
    // Simulate the lock having been taken over while we were running.
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, nonce: 'someone-else', ts: Date.now() }));
  });
  assert.ok(fs.existsSync(lock), 'foreign lock must survive our release');
  fs.rmSync(root, { recursive: true, force: true });
});

test('P0-01: writes keep a valid .bak of the last good state', async () => {
  const root = fixture();
  await run(root, ['state', 'add-blocker', 'one']);
  await run(root, ['state', 'add-blocker', 'two']);
  const bak = JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'state.json.bak'), 'utf8'));
  assert.strictEqual(bak.blockers.length, 1);
  fs.rmSync(root, { recursive: true, force: true });
});
