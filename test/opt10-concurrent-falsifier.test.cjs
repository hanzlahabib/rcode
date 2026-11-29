'use strict';
// OPT-10: verifier + falsifier spawn concurrently; falsifier keeps input isolation.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'rcode', 'workflows');
const GOAL = fs.readFileSync(path.join(ROOT, 'execute-verify-phase-goal.md'), 'utf8');
const VERIFY = fs.readFileSync(path.join(ROOT, 'verify-phase.md'), 'utf8');

test('execute-verify-phase-goal spawns verifier and falsifier concurrently', () => {
  assert.match(GOAL, /OPT-10/);
  assert.match(GOAL, /same assistant message/);
  assert.match(GOAL, /concurrent/i);
  // Two Task( blocks with the two roles before the merge/wait section.
  const waitAt = GOAL.indexOf('Wait for **both** Task results');
  assert.ok(waitAt > 0, 'must wait for both after the dual spawn');
  const spawnRegion = GOAL.slice(0, waitAt);
  assert.equal((spawnRegion.match(/subagent_type="rcode-verifier"/g) || []).length, 2);
  assert.match(spawnRegion, /description="Verify phase/);
  assert.match(spawnRegion, /description="Falsify phase/);
  // Must not gate the falsifier spawn on a prior passed status.
  assert.doesNotMatch(spawnRegion, /mandatory when status is `passed`/i);
});

test('falsifier prompt keeps SUMMARY/VERIFICATION isolation', () => {
  const falsifyStart = GOAL.indexOf('description="Falsify phase');
  assert.ok(falsifyStart > 0);
  const falsifyBlock = GOAL.slice(falsifyStart, GOAL.indexOf('Wait for **both**'));
  assert.match(falsifyBlock, /INPUT ISOLATION/);
  assert.match(falsifyBlock, /Do NOT read any \*-SUMMARY\.md or \*-VERIFICATION\.md/);
  assert.doesNotMatch(falsifyBlock, /A previous agent concluded/);
  assert.match(falsifyBlock, /Do NOT assume it passed/);
});

test('merge table covers passed+REFUTED, passed+UPHELD, and unfalsified', () => {
  assert.match(GOAL, /`REFUTED`/);
  assert.match(GOAL, /`UPHELD`/);
  assert.match(GOAL, /unfalsified/);
  assert.match(GOAL, /falsification: upheld/);
  assert.match(GOAL, /gaps_found/);
});

test('verify-phase falsification_pass points at OPT-10 concurrent contract', () => {
  const step = VERIFY.slice(
    VERIFY.indexOf('<step name="falsification_pass">'),
    VERIFY.indexOf('</step>', VERIFY.indexOf('<step name="falsification_pass">')),
  );
  assert.match(step, /OPT-10/);
  assert.match(step, /concurrently/);
  assert.match(step, /input isolation/i);
});
