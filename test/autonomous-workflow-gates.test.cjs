'use strict';
// OPT-19 / LAT-07: autonomous runs plan/execute flat (no Task wrapping a Skill) and its review gate
// uses the same key and default as execute, so review is never silently skipped by a missing key.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const R = path.join(__dirname, '..', 'rcode', 'workflows');
const read = (...p) => fs.readFileSync(path.join(R, ...p), 'utf8');

test('no autonomous step spawns a Task whose prompt runs a Skill (nested spawn)', () => {
  const dir = path.join(R, 'autonomous', 'steps');
  const offenders = [];
  for (const f of fs.readdirSync(dir)) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of t.matchAll(/Task\(([\s\S]*?)\n\)/g)) if (/Skill\(/.test(m[1])) offenders.push(f);
  }
  assert.deepStrictEqual(offenders, []);
});

test('autonomous review gate reads workflow.code_review_enabled with default true, like execute', () => {
  const auto = read('autonomous', 'steps', '04-phase-plan-execute.md');
  const exec = read('execute', 'steps', '05-review-gate.md');
  const key = (t) => (t.match(/config-get workflow\.(code_review_enabled)[^\n]*\|\| echo "(true|false)"/) || []);
  assert.deepStrictEqual(key(auto).slice(1), ['code_review_enabled', 'true']);
  assert.deepStrictEqual(key(exec).slice(1), key(auto).slice(1), 'same key and same default in both workflows');
  assert.doesNotMatch(auto, /"code_review"\[\^,\}\]\*/, 'the old grep-the-whole-config probe is gone');
});

test('interactive mode no longer promises background plan/execute agents', () => {
  const auto = read('autonomous', 'steps', '04-phase-plan-execute.md');
  assert.doesNotMatch(auto, /run_in_background=true/);
});

test('no autonomous step still describes the retired background-agent overlap', () => {
  const dir = path.join(R, 'autonomous', 'steps');
  for (const f of fs.readdirSync(dir)) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.doesNotMatch(t, /dispatch plan\+execute as background agents/, f);
    assert.doesNotMatch(t, /wait for Phase N's execute agent/, f);
    assert.doesNotMatch(t, /Wait for the (?:plan|execute) agent/, f);
  }
});
