'use strict';
// P4-04: the published package ships the notices that its inlined/ported code requires.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('ATTRIBUTION.md and THIRD-PARTY-NOTICES.md are in package.json files[] and exist', () => {
  for (const f of ['ATTRIBUTION.md', 'THIRD-PARTY-NOTICES.md', 'LICENSE']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} missing`);
  }
  assert.ok(pkg.files.includes('ATTRIBUTION.md'));
  assert.ok(pkg.files.includes('THIRD-PARTY-NOTICES.md'));
});

test('every bundled devDependency (everything except the esbuild build tool) has a notice entry', () => {
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  const bundled = Object.keys(pkg.devDependencies || {}).filter((d) => d !== 'esbuild');
  const missing = bundled.filter((d) => !new RegExp(`^## ${d.replace(/[/@.]/g, '\\$&')}@`, 'm').test(notices));
  assert.deepStrictEqual(missing, []);
});

test('notices contain real licence text, not placeholders', () => {
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  assert.ok((notices.match(/Permission is hereby granted|Redistribution and use|Permission to use, copy, modify/g) || []).length >= 20);
  // The ported-skills notice was compared with the upstream LICENSE (copyright line + standard MIT body).
  assert.match(notices, /Copyright \(c\) 2025 BMad Code, LLC/);
  assert.match(notices, /compared on 2026-11-27 with the upstream/);
  assert.match(notices, /TRADEMARK NOTICE/);
});
