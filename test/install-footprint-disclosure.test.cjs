'use strict';
/**
 * FIXLIST #13 — installer footprint / global side effects must be disclosed
 * (opt-out + cleanup paths) even while default behavior stays product-owned.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

test('install --help documents global footprint, dry-run, opt-out, and cleanup', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cli', 'install.js'), 'utf8');
  const help = src.slice(src.indexOf('function printHelp'), src.indexOf('Main install routine'));
  assert.match(help, /--global/);
  assert.match(help, /FIXLIST #13/);
  assert.match(help, /RCODE_NO_POSTINSTALL/);
  assert.match(help, /rcode nuke/);
  assert.match(help, /--dry-run/);
  assert.match(help, /--profile minimal/);
});

test('postinstall receipt mentions opt-out and cleanup', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cli', 'postinstall.js'), 'utf8');
  assert.match(src, /RCODE_NO_POSTINSTALL/);
  assert.match(src, /Wrote global IDE assets under ~\/\.claude/);
  assert.match(src, /rcode nuke/);
});

test('install.md has footprint and isolation section', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'install.md'), 'utf8');
  assert.match(doc, /Install footprint & isolation \(FIXLIST #13\)/);
  assert.match(doc, /RCODE_NO_POSTINSTALL/);
  assert.match(doc, /rcode uninstall/);
});
