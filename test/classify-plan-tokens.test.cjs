'use strict';
// OPT-04: classify-plan matches path tokens and whole words, not substrings.
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const cls = (files, objective = '') => JSON.parse(spawnSync(process.execPath, [TOOLS, 'classify-plan', `--files=${files.join(',')}`, `--objective=${objective}`], { env: { ...process.env, RCODE_PROJECT_ROOT: process.cwd() }, encoding: 'utf8' }).stdout).classification;

for (const [files, want] of [
  [['scripts/build.cjs'], 'other'], [['src/rapid/thing.ts'], 'other'], [['docs/guide/setup.md'], 'other'], [['lib/quiet.js'], 'other'],
  [['src/feedback/form.ts'], 'other'], [['test/suite.test.js'], 'other'],
  [['src/db/schema.ts'], 'backend'], [['src/api/users.ts'], 'backend'], [['server/index.js'], 'backend'], [['src/services/mail.ts'], 'backend'], [['src/userService.ts'], 'backend'],
  [['src/components/Button.tsx'], 'frontend'], [['styles/app.css'], 'frontend'], [['src/ui/modal.ts'], 'frontend'], [['client/app.js'], 'frontend'], [['src/ClientCard.ts'], 'frontend'],
  [['src/ui/a.ts', 'src/api/b.ts'], 'full-stack'],
]) test(`${files.join(',')} -> ${want}`, () => assert.strictEqual(cls(files), want));

for (const [obj, want] of [
  ['build the release pipeline', 'other'], ['required fields check', 'other'], ['rapid prototype', 'other'], ['fix the guide wording', 'other'],
  ['add a React component', 'frontend'], ['improve ui polish', 'frontend'], ['add an API endpoint', 'backend'], ['database schema change', 'backend'],
]) test(`objective "${obj}" -> ${want}`, () => assert.strictEqual(cls([], obj), want));
