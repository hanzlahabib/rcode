'use strict';
/**
 * FIXLIST #14 — install --help must not advertise Gemini as a working peer IDE.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const HELP = fs.readFileSync(path.join(__dirname, '..', 'cli', 'install.js'), 'utf8');

test('install help lists gemini as planned/not implemented, not as a live Installs target', () => {
  const helpBlock = HELP.slice(HELP.indexOf('Usage:'), HELP.indexOf('Main install routine'));
  assert.match(helpBlock, /Planned \(not implemented\): gemini|PLANNED — installer refuses/i);
  assert.doesNotMatch(
    helpBlock,
    /--ide <name>\s+target IDE \(claude, cursor, gemini; default: claude\)/,
  );
  assert.doesNotMatch(
    helpBlock,
    /^\s*gemini:\s+target\/\.gemini\/rcode\/\s+Gemini CLI commands/m,
  );
});

test('install.md troubleshooting does not claim Gemini is a supported install target', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'install.md'), 'utf8');
  assert.doesNotMatch(doc, /install \*into\* Claude Code \/ Cursor \/ Gemini/);
  assert.match(doc, /Gemini CLI install is not implemented yet/i);
});
