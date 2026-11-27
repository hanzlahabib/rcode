'use strict';
// P2-05: a regression gate is an ordinary approved gate. This pins the shipped example: it parses, every gate is
// argv-only, and after a human `gate approve` the regression gate runs and records write-once evidence.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const G = require('../rcode/bin/lib/gate-runner.cjs');

const EXAMPLE = path.join(__dirname, '..', 'rcode', 'templates', 'gates.example.json');

test('the example is valid gate config: ids unique, argv-only, bounded timeouts', () => {
  const { gates } = JSON.parse(fs.readFileSync(EXAMPLE, 'utf8'));
  assert.ok(gates.some((g) => g.id === 'regression'));
  assert.strictEqual(new Set(gates.map((g) => g.id)).size, gates.length);
  for (const g of gates) { assert.ok(Array.isArray(g.argv) && g.argv.every((a) => typeof a === 'string')); assert.ok(g.timeout_s > 0 && g.timeout_s <= 3600); }
});

test('unapproved it will not run; approved, a regression gate records evidence for the current HEAD', async () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-gx-')));
  const sh = (...a) => spawnSync('git', a, { cwd: root });
  sh('init', '-q'); sh('config', 'user.email', 't@t'); sh('config', 'user.name', 't'); fs.mkdirSync(path.join(root, '.rcode')); fs.writeFileSync(path.join(root, '.gitignore'), '.rcode/\n'); fs.writeFileSync(path.join(root, 'a.txt'), 'x'); sh('add', '-A'); sh('commit', '-qm', 'init');
  const cfg = JSON.parse(fs.readFileSync(EXAMPLE, 'utf8')); cfg.gates = [{ id: 'regression', argv: [process.execPath, '-e', 'process.exit(0)'], cwd: '.', timeout_s: 30 }];
  fs.writeFileSync(path.join(root, '.rcode', 'gates.json'), JSON.stringify(cfg));
  const runDir = path.join(root, '.rcode', 'runs', 'r1'); fs.mkdirSync(runDir, { recursive: true });
  await assert.rejects(() => G.runGate(root, runDir, { gate_id: 'regression' }), /not approved/);
  G.approve(root);
  const ev = await G.runGate(root, runDir, { gate_id: 'regression' });
  assert.strictEqual(ev.status, 'passed'); assert.strictEqual(ev.exit_code, 0);
  assert.strictEqual(ev.git_head, sh('rev-parse', 'HEAD').stdout.toString().trim());
  assert.strictEqual(G.verifyEvidence(root, ev).ok, true);
});
