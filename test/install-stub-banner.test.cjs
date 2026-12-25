'use strict';
/**
 * FIXLIST #15 — generated planning stubs must not leak internal issue URLs
 * or the legacy rihal-code brand into consumer .planning/ files.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { seedStarterPlanning } = require('../cli/lib/install-scaffold.cjs');

test('seedStarterPlanning banners have no issue URLs or rihal-code brand', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rcode-stub-banner-'));
  assert.strictEqual(seedStarterPlanning(dir, 'Demo'), true);
  for (const name of ['PROJECT.md', 'ROADMAP.md', 'STATE.md']) {
    const text = fs.readFileSync(path.join(dir, '.planning', name), 'utf8');
    assert.match(text, /<!-- INSTALL STUB/);
    assert.doesNotMatch(text, /issues\/\d+/);
    assert.doesNotMatch(text, /github\.com\/\S+\/issues/);
    assert.doesNotMatch(text, /rihal-code/i);
  }
});

test('dist banner source comment uses rcode, not rihal-code', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build.cjs'), 'utf8');
  assert.match(src, /Source: github\.com\/hanzlahabib\/rcode/);
  assert.doesNotMatch(src, /Source: github\.com\/hanzlahabib\/rihal-code/);
});
