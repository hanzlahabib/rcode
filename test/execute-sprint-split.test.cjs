'use strict';
// OPT-08: execute-sprint.md is a slim core; tdd/checkpoint/deviation load on demand.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readWorkflowWithSteps, WORKFLOWS_DIR } = require('./helpers/workflow-text.cjs');

const CORE = path.join(WORKFLOWS_DIR, 'execute-sprint.md');
const ON_DEMAND = path.join(WORKFLOWS_DIR, 'execute-sprint', 'on-demand');
const EXPECTED = ['checkpoint.md', 'deviation.md', 'tdd.md'];

test('execute-sprint orchestrator is thin and points at steps + on-demand without @-includes', () => {
  const core = fs.readFileSync(CORE, 'utf8');
  const bytes = Buffer.byteLength(core);
  assert.ok(bytes < 4000, `orchestrator is ${bytes} B — expected under 4KB after step-file split`);
  assert.ok(core.split('\n').length <= 150);
  assert.match(core, /OPT-08/);
  // Step files listed as plain paths.
  for (let i = 1; i <= 8; i++) {
    const n = String(i).padStart(2, '0');
    assert.match(core, new RegExp(`\`\\.rcode/workflows/execute-sprint/steps/${n}-`));
  }
  for (const f of EXPECTED) {
    // on-demand paths live in step 01; orchestrator mentions the on-demand dir
    assert.ok(!core.includes(`@\.rcode/workflows/execute-sprint/on-demand/${f}`));
  }
  assert.doesNotMatch(core, /<deviation_rules>/);
  assert.doesNotMatch(core, /<tdd_plan_execution>/);
  assert.doesNotMatch(core, /<task_commit>/);
});

test('on-demand files exist, carry the moved sections, and stay small', () => {
  const files = fs.readdirSync(ON_DEMAND).filter((f) => f.endsWith('.md')).sort();
  assert.deepEqual(files, EXPECTED);
  const bodies = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(ON_DEMAND, f), 'utf8')]));
  assert.match(bodies['deviation.md'], /<deviation_rules>/);
  assert.match(bodies['deviation.md'], /<authentication_gates>/);
  assert.match(bodies['tdd.md'], /<tdd_plan_execution>/);
  assert.match(bodies['checkpoint.md'], /<step name="checkpoint_protocol">/);
  assert.match(bodies['checkpoint.md'], /checkpoint_return_for_orchestrator/);
  for (const f of files) {
    const lines = bodies[f].split('\n').length;
    assert.ok(lines <= 120, `${f} has ${lines} lines`);
  }
  // Step 01 lists each on-demand path as a plain (non-@) reference.
  const step01 = fs.readFileSync(path.join(WORKFLOWS_DIR, 'execute-sprint', 'steps', '01-owner-preamble.md'), 'utf8');
  for (const f of EXPECTED) {
    const rel = `.rcode/workflows/execute-sprint/on-demand/${f}`;
    assert.ok(step01.includes(`\`${rel}\``), `${rel} must be listed in step 01`);
    assert.ok(!step01.includes(`@${rel}`), `${rel} must not be @-included`);
  }
});

test('behavioral concat still sees completion-precedence and deviation rules', () => {
  const text = readWorkflowWithSteps('execute-sprint.md');
  assert.match(text, /<verify><automated>/);
  assert.match(text, /Highest authority/);
  assert.match(text, /<deviation_rules>/);
  assert.match(text, /RED-GREEN-REFACTOR/);
  assert.match(text, /CHECKPOINT:/);
});

test('execute-waves Task context @-includes only the core execute-sprint, not on-demand files', () => {
  const waves = fs.readFileSync(path.join(WORKFLOWS_DIR, 'execute-waves.md'), 'utf8');
  assert.match(waves, /@\.rcode\/workflows\/execute-sprint\.md/);
  assert.doesNotMatch(waves, /@\.rcode\/workflows\/execute-sprint\/on-demand\//);
  assert.match(waves, /OPT-08/);
  // Unconditional tdd.md @-include removed — executor Reads on demand.
  assert.doesNotMatch(waves, /@\.rcode\/references\/tdd\.md/);
});
