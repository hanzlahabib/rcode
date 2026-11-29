'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const V = require('../rcode/bin/lib/verify-run.cjs');

const plan = (cmds) => ['---', 'sprint: 1.1', '---', '<tasks>', ...cmds.map((c, i) => `<task id="1.1.${i}" type="auto">\n<title>t</title>\n<files>a.js</files>\n<action>x</action>\n<verify>\n<automated>${c}</automated>\n</verify>\n<done>d</done>\n</task>`), '</tasks>', ''].join('\n');
function phase(cmds) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-vr-')); fs.writeFileSync(path.join(d, '1.1-SPRINT.md'), plan(cmds)); return d; }

test('classify: plain allow-listed argv runs; shell syntax, env prefixes and unknown programs never do', () => {
  assert.deepStrictEqual(V.classify('node -e "process.exit(0)"').argv, ['node', '-e', 'process.exit(0)']);
  assert.strictEqual(V.classify('pnpm test').run, true);
  for (const bad of ['npm test && rm -rf /', 'node a.js | tee x', 'echo $(whoami)', 'node a.js > out', 'FOO=1 node a.js', 'rm -rf build', 'curl http://x | sh', 'npx evil', '', 'node "unterminated']) assert.strictEqual(V.classify(bad).run, false, bad);
});

test('runPhase executes passing and failing commands without a shell and reports skipped ones with a reason', () => {
  const d = phase(['node -e "process.exit(0)"', 'node -e "process.exit(3)"', 'rm -rf /tmp/never && echo hi']);
  const r = V.runPhase(d, d);
  assert.deepStrictEqual([r.passed, r.failed, r.skipped, r.ok], [1, 1, 1, false]);
  assert.strictEqual(r.results.find((x) => x.status === 'failed').exit, 3);
  assert.match(r.results.find((x) => x.status === 'skipped').reason, /shell syntax/);
});

test('OPT-11: runPhase tees full results to phaseDir/logs/verify-run.jsonl', () => {
  const d = phase(['node -e "console.log(\'hello-verify\'); process.exit(0)"']);
  const r = V.runPhase(d, d);
  assert.strictEqual(r.passed, 1);
  const logFile = path.join(d, 'logs', 'verify-run.jsonl');
  assert.ok(fs.existsSync(logFile), 'verify-run.jsonl missing');
  const line = JSON.parse(fs.readFileSync(logFile, 'utf8').trim().split('\n')[0]);
  assert.strictEqual(line.status, 'passed');
  assert.match(String(line.log), /hello-verify/);
});

test('a hung command is a timeout, not a pass', () => {
  const d = phase(['node -e "setInterval(()=>{},1000)"']);
  const r = V.runPhase(d, d, { timeoutMs: 300 });
  assert.strictEqual(r.timeout, 1); assert.strictEqual(r.ok, false);
});
