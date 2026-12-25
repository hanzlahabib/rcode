'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const G = require('../rcode/bin/lib/read-guard.cjs');
const HOOKS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-hooks.cjs');

function proj(config) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-rg-')); fs.mkdirSync(path.join(d, '.rcode'));
  if (config) fs.writeFileSync(path.join(d, '.rcode', 'config.yaml'), config);
  fs.writeFileSync(path.join(d, 'big.log'), 'x'.repeat(G.MAX_UNBOUNDED_BYTES + 1));
  fs.writeFileSync(path.join(d, 'small.js'), 'x'.repeat(1000));
  fs.writeFileSync(path.join(d, 'shot.png'), 'x'.repeat(G.MAX_UNBOUNDED_BYTES + 1));
  return d;
}
const hook = (d, tool_input) => spawnSync(process.execPath, [HOOKS, 'read-guard'], { cwd: d, input: JSON.stringify({ tool_name: 'Read', tool_input }), encoding: 'utf8' });

test('blocks an unbounded read of a big file, with the way out in the message', () => {
  const d = proj(); const r = hook(d, { file_path: path.join(d, 'big.log') });
  assert.strictEqual(r.status, 2); assert.match(r.stderr, /offset\/limit|Grep/);
});
test('allows ranged reads, small files, rendered media types and explicit allow_large', () => {
  const d = proj();
  for (const ti of [{ file_path: path.join(d, 'big.log'), limit: 200 }, { file_path: path.join(d, 'big.log'), offset: 10 }, { file_path: path.join(d, 'small.js') }, { file_path: path.join(d, 'shot.png') }, { file_path: path.join(d, 'big.log'), allow_large: true }, { file_path: path.join(d, 'missing.txt') }]) assert.strictEqual(hook(d, ti).status, 0, JSON.stringify(ti));
});
test('hooks.read_guard: off is the rollback, and garbage input fails open', () => {
  const d = proj('hooks:\n  read_guard: off\n');
  assert.strictEqual(hook(d, { file_path: path.join(d, 'big.log') }).status, 0);
  assert.strictEqual(spawnSync(process.execPath, [HOOKS, 'read-guard'], { cwd: d, input: 'not json', encoding: 'utf8' }).status, 0);
});
test('the template registers it on the Read matcher and the installer accepts the subcommand', () => {
  const t = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'rcode', 'templates', 'settings-hooks.json'), 'utf8'));
  const e = t.hooks.PreToolUse.find((x) => x.matcher === 'Read');
  assert.ok(e && /read-guard/.test(e.hooks[0].command));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'cli', 'lib', 'install-hooks.cjs'), 'utf8'), /'read-guard'/);
});
