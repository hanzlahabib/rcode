'use strict';
// P4-05: .orva/bin and .orva/bin/lib are the repo's tracked dogfood mirror of orva/bin and orva/bin/lib.
// They were byte-identical on the base, and the mirrored code is what `.orva/bin/orva-tools.cjs` runs when the
// repo dogfoods itself, so a stale or half-synced mirror (a new module required but missing) breaks it.
// Other mirrored dirs (workflows, agents, ...) were already stale on the base and are only REPORTED by
// scripts/mirror-drift.cjs, not gated here.
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { measure } = require('../scripts/mirror-drift.cjs');

test('.orva/bin and .orva/bin/lib mirror orva/bin and orva/bin/lib exactly', () => {
  const r = measure(path.join(__dirname, '..'));
  for (const dir of ['bin', 'bin/lib']) {
    const d = r.dirs[dir];
    assert.deepStrictEqual({ missing: d.missing_files, differing: d.differing_files }, { missing: [], differing: [] },
      `mirror drift in ${dir}. Sync with: for f in orva/${dir}/*.cjs; do cp "$f" ".orva/${dir}/"; done; git add -f .orva/${dir}`);
  }
});

test('mirror-drift is read-only and reports counts per directory', () => {
  const r = measure(path.join(__dirname, '..'));
  assert.ok(Number.isInteger(r.drift_total));
  assert.ok('bin/lib' in r.dirs && 'workflows' in r.dirs);
});
