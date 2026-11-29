'use strict';
// P2-02 (policy): protected paths decided symlink-aware; ordinary edits unaffected.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { check } = require('../rcode/bin/lib/protected-paths.cjs');

const root = () => { const r = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-pp-'))); fs.mkdirSync(path.join(r, '.rcode', 'evidence', 'r1'), { recursive: true }); fs.mkdirSync(path.join(r, 'src')); return r; };

for (const p of ['.rcode/evidence/r1/x.json', '.rcode/runs/r1/events.jsonl', '.rcode/approvals/push.json', '.rcode/gates.approved', '.git/config', '.git/hooks/pre-push',
  '.claude/settings.json', '.claude/settings.local.json', '.env', '.env.production', 'apps/web/.env.local', './.rcode/../.rcode/evidence/a', 'src/../.git/HEAD']) {
  test(`protected: ${p}`, () => assert.strictEqual(check(root(), p).protected, true));
}
for (const p of ['src/app.ts', 'README.md', '.rcode/config.yaml', '.rcode/state.json', '.rcode/gates.json', '.claude/commands/x.md', 'environment.md', 'src/.envelope.ts']) {
  test(`allowed: ${p}`, () => assert.strictEqual(check(root(), p).protected, false, p));
}

test('P4-06: Memory Bank paths are protected (must use memory write CLI)', () => {
  const r = root();
  fs.mkdirSync(path.join(r, '.rcode', 'memory', 'project'), { recursive: true });
  const v = check(r, '.rcode/memory/project/decisions.md');
  assert.strictEqual(v.protected, true);
  assert.strictEqual(v.kind, 'memory');
  assert.match(v.reason, /memory write/);
  assert.strictEqual(check(r, '.rcode/memory/distillates/project.distillate.md').protected, true);
});

test('P2-02-C03: a symlink into the evidence dir is protected (and so is a new file beneath it)', () => {
  const r = root();
  fs.symlinkSync(path.join(r, '.rcode', 'evidence'), path.join(r, 'src', 'innocent'));
  assert.strictEqual(check(r, 'src/innocent/r1/forged.json').protected, true);
  assert.strictEqual(check(r, 'src/innocent').protected, true);
});

test('paths outside the project are not claimed as protected by this policy (another layer owns them)', () => {
  assert.strictEqual(check(root(), '/etc/passwd').protected, false);
});
