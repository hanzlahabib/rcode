'use strict';
// P0-10: gates are either real or visibly "not implemented" — never silently empty.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const { readWorkflowWithSteps } = require('./helpers/workflow-text.cjs');
const wf = (n) => fs.readFileSync(path.join(__dirname, '..', 'rcode', 'workflows', n), 'utf8');
// execute-sprint (and other step-split workflows) — assert against core+steps concat.
const wfAll = (n) => readWorkflowWithSteps(n);

test('P0-10: no workflow pipes verify artifacts/key-links stderr to /dev/null', () => {
  for (const f of ['verify-phase.md', 'execute-waves.md']) {
    assert.ok(!/verify (artifacts|key-links)[^\n]*2>\/dev\/null/.test(wf(f)), f);
  }
});

test('P0-10: execute-sprint tests for an interrupted agent BEFORE clearing the marker', () => {
  const t = wfAll('execute-sprint.md');
  const step = t.slice(t.indexOf('<step name="init_agent_tracking">'), t.indexOf('</step>', t.indexOf('<step name="init_agent_tracking">')));
  const testAt = step.indexOf('if [ -f .planning/current-agent-id.txt ]');
  const bashBlock = step.slice(0, step.indexOf('```', step.indexOf('```bash') + 7));
  const rmAt = bashBlock.indexOf('rm -f .planning/current-agent-id.txt');
  assert.ok(testAt > -1, 'detector present');
  assert.strictEqual(rmAt, -1, 'no rm inside the detector block before the test');
});
