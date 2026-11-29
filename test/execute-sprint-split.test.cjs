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

test('execute-sprint core is smaller than the pre-split ~42KB and declares on-demand table', () => {
  const core = fs.readFileSync(CORE, 'utf8');
  const bytes = Buffer.byteLength(core);
  assert.ok(bytes < 40000, `core is ${bytes} B — expected under 40KB after OPT-08`);
  assert.match(core, /<on_demand_sections>/);
  assert.match(core, /OPT-08/);
  for (const f of EXPECTED) {
    const rel = `.rcode/workflows/execute-sprint/on-demand/${f}`;
    assert.ok(core.includes(`\`${rel}\``), `${rel} must be listed`);
    assert.ok(!core.includes(`@${rel}`), `${rel} must not be @-included`);
  }
  // Moved content must not remain inline in the core.
  assert.doesNotMatch(core, /<deviation_rules>/);
  assert.doesNotMatch(core, /<tdd_plan_execution>/);
  assert.doesNotMatch(core, /<step name="checkpoint_protocol">/);
  assert.doesNotMatch(core, /<authentication_gates>/);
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
