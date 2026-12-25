#!/usr/bin/env node
/**
 * scripts/mirror-drift.cjs — P4-05: read-only report of drift between the package sources (rcode/) and this
 * repo's tracked dogfood mirror (.rcode/). The mirror is GENERATED (edit rcode/, never .rcode/); this only
 * measures how stale it is. It writes nothing. Exit 0 always unless --fail-on-drift is passed.
 * Usage: node scripts/mirror-drift.cjs [--json] [--fail-on-drift] [repoRoot]
 */
'use strict';
const fs = require('fs');
const path = require('path');

const PAIRS = ['bin', 'bin/lib', 'workflows', 'templates', 'references', 'agents'];

function files(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort(); } catch { return null; }
}

function measure(root) {
  const out = {};
  for (const rel of PAIRS) {
    const src = files(path.join(root, 'rcode', rel)); const mir = files(path.join(root, '.rcode', rel));
    if (src === null) { out[rel] = { skipped: 'no source dir' }; continue; }
    if (mir === null) { out[rel] = { source: src.length, mirror: 0, missing: src.length, differing: 0, extra: 0, skipped_mirror: 'no mirror dir' }; continue; }
    const mset = new Set(mir);
    const missing = src.filter((f) => !mset.has(f));
    const differing = src.filter((f) => mset.has(f) && !fs.readFileSync(path.join(root, 'rcode', rel, f)).equals(fs.readFileSync(path.join(root, '.rcode', rel, f))));
    const extra = mir.filter((f) => !src.includes(f));
    out[rel] = { source: src.length, mirror: mir.length, missing: missing.length, differing: differing.length, extra: extra.length, missing_files: missing, differing_files: differing };
  }
  const total = Object.values(out).reduce((n, v) => n + (v.missing || 0) + (v.differing || 0), 0);
  return { drift_total: total, dirs: out };
}

module.exports = { measure };

if (require.main === module) {
  const root = path.resolve(process.argv.find((a, i) => i > 1 && !a.startsWith('--')) || path.join(__dirname, '..'));
  const r = measure(root);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`mirror drift (rcode/ -> .rcode/): ${r.drift_total} file(s) missing or differing`);
    for (const [d, v] of Object.entries(r.dirs)) console.log(`  ${d.padEnd(11)} ${v.skipped ? v.skipped : `source ${v.source}, missing ${v.missing}, differing ${v.differing}, extra ${v.extra}`}`);
    console.log('The mirror is generated: regenerate with the installer, never edit .rcode/ by hand.');
  }
  process.exit(process.argv.includes('--fail-on-drift') && r.drift_total > 0 ? 1 : 0);
}
