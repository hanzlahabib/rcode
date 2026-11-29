'use strict';
// P4-05: tracked dogfood mirror (.rcode/{bin,bin/lib,workflows,templates,references,agents})
// must stay byte-identical to rcode/. Stale mirrors break dogfood (missing requires, old workflows).
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { measure } = require('../scripts/mirror-drift.cjs');

const GATED = ['bin', 'bin/lib', 'workflows', 'templates', 'references', 'agents'];

test('tracked .rcode mirror dirs match rcode/ exactly (P4-05)', () => {
  const r = measure(path.join(__dirname, '..'));
  for (const dir of GATED) {
    const d = r.dirs[dir];
    assert.deepStrictEqual(
      { missing: d.missing_files || [], differing: d.differing_files || [] },
      { missing: [], differing: [] },
      `mirror drift in ${dir}. Sync: cp rcode/${dir}/* .rcode/${dir}/ (git add -f for gitignored paths)`,
    );
  }
  assert.strictEqual(r.drift_total, 0, 'expected zero mirror drift across gated dirs');
});

test('mirror-drift is read-only and reports counts per directory', () => {
  const r = measure(path.join(__dirname, '..'));
  assert.ok(Number.isInteger(r.drift_total));
  assert.ok('bin/lib' in r.dirs && 'workflows' in r.dirs);
});
