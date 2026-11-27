'use strict';
// P0-10: gates are either real or visibly "not implemented" — never silently empty.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const wf = (n) => fs.readFileSync(path.join(__dirname, '..', 'rcode', 'workflows', n), 'utf8');

for (const sub of ['artifacts', 'key-links']) {
  test(`P0-10: verify ${sub} exits non-zero and says NOT IMPLEMENTED`, () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-gate-'));
    fs.mkdirSync(path.join(root, '.rcode'));
    const r = spawnSync(process.execPath, [TOOLS, 'verify', sub, 'x.md'], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
    assert.notStrictEqual(r.status, 0);
    assert.match(r.stderr + r.stdout, /NOT IMPLEMENTED/);
  });
}

test('P0-10: no workflow pipes verify artifacts/key-links stderr to /dev/null', () => {
  for (const f of ['verify-phase.md', 'execute-waves.md']) {
    assert.ok(!/verify (artifacts|key-links)[^\n]*2>\/dev\/null/.test(wf(f)), f);
  }
});

test('P0-10: execute-sprint tests for an interrupted agent BEFORE clearing the marker', () => {
  const t = wf('execute-sprint.md');
  const step = t.slice(t.indexOf('<step name="init_agent_tracking">'), t.indexOf('</step>', t.indexOf('<step name="init_agent_tracking">')));
  const testAt = step.indexOf('if [ -f .planning/current-agent-id.txt ]');
  const bashBlock = step.slice(0, step.indexOf('```', step.indexOf('```bash') + 7));
  const rmAt = bashBlock.indexOf('rm -f .planning/current-agent-id.txt');
  assert.ok(testAt > -1, 'detector present');
  assert.strictEqual(rmAt, -1, 'no rm inside the detector block before the test');
});
