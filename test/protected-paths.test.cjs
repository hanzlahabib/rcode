'use strict';
// P2-02 (policy): protected paths decided symlink-aware; ordinary edits unaffected.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { check } = require('../orva/bin/lib/protected-paths.cjs');

const root = () => { const r = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-pp-'))); fs.mkdirSync(path.join(r, '.orva', 'evidence', 'r1'), { recursive: true }); fs.mkdirSync(path.join(r, 'src')); return r; };

for (const p of ['.orva/evidence/r1/x.json', '.orva/runs/r1/events.jsonl', '.orva/approvals/push.json', '.orva/gates.approved', '.git/config', '.git/hooks/pre-push',
  '.claude/settings.json', '.claude/settings.local.json', '.env', '.env.production', 'apps/web/.env.local', './.orva/../.orva/evidence/a', 'src/../.git/HEAD']) {
  test(`protected: ${p}`, () => assert.strictEqual(check(root(), p).protected, true));
}
for (const p of ['src/app.ts', 'README.md', '.orva/config.yaml', '.orva/state.json', '.orva/gates.json', '.claude/commands/x.md', 'environment.md', 'src/.envelope.ts']) {
  test(`allowed: ${p}`, () => assert.strictEqual(check(root(), p).protected, false, p));
}

test('P2-02-C03: a symlink into the evidence dir is protected (and so is a new file beneath it)', () => {
  const r = root();
  fs.symlinkSync(path.join(r, '.orva', 'evidence'), path.join(r, 'src', 'innocent'));
  assert.strictEqual(check(r, 'src/innocent/r1/forged.json').protected, true);
  assert.strictEqual(check(r, 'src/innocent').protected, true);
});

test('paths outside the project are not claimed as protected by this policy (another layer owns them)', () => {
  assert.strictEqual(check(root(), '/etc/passwd').protected, false);
});
