'use strict';
/**
 * FIXLIST #12 — duplicate rihal- and rcode- roster cleanup must be discoverable
 * from install warning + getting-started / install docs (tooling already exists).
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

test('install warn points at migrate-namespace --yes and doctor', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cli', 'install.js'), 'utf8');
  assert.match(src, /rcode migrate-namespace --yes/);
  assert.match(src, /rcode doctor/);
  assert.match(src, /doubles slash\/skill roster size/);
});

test('getting-started and install docs document migrate-namespace dry-run and --yes', () => {
  const gs = fs.readFileSync(path.join(ROOT, 'docs', 'getting-started.md'), 'utf8');
  const inst = fs.readFileSync(path.join(ROOT, 'docs', 'install.md'), 'utf8');
  for (const doc of [gs, inst]) {
    assert.match(doc, /migrate-namespace/);
    assert.match(doc, /migrate-namespace --yes/);
    assert.match(doc, /FIXLIST #12/);
  }
});

test('cli help lists migrate-namespace', () => {
  const idx = fs.readFileSync(path.join(ROOT, 'cli', 'index.js'), 'utf8');
  assert.match(idx, /migrate-namespace/);
  assert.match(idx, /rihal-\*/);
});
