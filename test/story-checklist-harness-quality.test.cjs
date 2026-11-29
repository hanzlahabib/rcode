'use strict';
/**
 * FIXLIST #20 — story draft/DoD checklists must gate harness-style pseudocode bugs.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const draft = fs.readFileSync(path.join(ROOT, 'rcode/references/checklist-story-draft.md'), 'utf8');
const dod = fs.readFileSync(path.join(ROOT, 'rcode/references/checklist-story-dod.md'), 'utf8');
const create = fs.readFileSync(path.join(ROOT, 'rcode/workflows/create-story.md'), 'utf8');

test('checklist-story-draft gates iterator mutation, bare except, and overwrite', () => {
  assert.match(draft, /FIXLIST #20/);
  assert.match(draft, /live-iterator mutation|mutat.*while iterating/i);
  assert.match(draft, /except Exception/);
  assert.match(draft, /blind overwrite|overwrite/i);
});

test('checklist-story-dod repeats the three harness quality gates', () => {
  assert.match(dod, /FIXLIST #20|live-iterator mutation/);
  assert.match(dod, /except Exception|broad exception/);
  assert.match(dod, /overwrite/);
});

test('create-story entry gate references FIXLIST #20 pseudocode checks', () => {
  assert.match(create, /FIXLIST #20/);
  assert.match(create, /except Exception/);
});
