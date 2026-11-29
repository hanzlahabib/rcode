'use strict';
// P4-06: Memory Bank + decision/blocker writers redact via secret-scan before persist.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SECRET = 'sk-FIXTURE0123456789abcdefghijkl';
const mw = require('../rcode/bin/lib/memory-write.cjs');

function tmpRcode() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-mw-'));
  const rcode = path.join(root, '.rcode');
  fs.mkdirSync(path.join(rcode, 'memory', 'project'), { recursive: true });
  return { root, rcode };
}

test('P4-06: memory write redacts secrets before the file hits disk', () => {
  const { rcode } = tmpRcode();
  const r = mw.writeMemoryFile(rcode, 'project/stack.md', `# Stack\napi_key = "${SECRET}"\npassword: hunter2hunter2\n`);
  assert.strictEqual(r.ok, true);
  assert.ok(r.redacted >= 2);
  const disk = fs.readFileSync(path.join(rcode, 'memory', 'project', 'stack.md'), 'utf8');
  assert.ok(!disk.includes(SECRET));
  assert.ok(!disk.includes('hunter2hunter2'));
  assert.match(disk, /REDACTED/);
});

test('P4-06: memory append redacts and refuses path escape', () => {
  const { rcode } = tmpRcode();
  mw.writeMemoryFile(rcode, 'project/decisions.md', '# Decisions\n\n');
  const r = mw.appendMemoryFile(rcode, 'project/decisions.md', `\n### x\nkey ${SECRET}\n`);
  assert.ok(r.redacted >= 1);
  const disk = fs.readFileSync(path.join(rcode, 'memory', 'project', 'decisions.md'), 'utf8');
  assert.ok(!disk.includes(SECRET));
  assert.throws(() => mw.writeMemoryFile(rcode, '../escape.md', 'x'), /unsafe|outside/);
  assert.throws(() => mw.writeMemoryFile(rcode, '/tmp/x.md', 'x'), /unsafe|outside/);
});

test('P4-06: add-decision and add-blocker redact before state persist', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-dec-'));
  const rcode = path.join(root, '.rcode');
  fs.mkdirSync(rcode, { recursive: true });
  const statePath = path.join(rcode, 'state.json');
  const stateIo = require('../rcode/bin/lib/state-io.cjs');
  const decisions = require('../rcode/bin/lib/state-decisions.cjs');

  const initial = stateIo.defaultState('fx', root);
  stateIo.writeState(initial, statePath, rcode, root);

  const deps = {
    readState: () => stateIo.readState(statePath, rcode, root),
    writeState: (s) => stateIo.writeState(s, statePath, rcode, root),
    writeStateCompact: stateIo.writeStateCompact,
    defaultState: () => stateIo.defaultState('fx', root),
    migrateState: stateIo.migrateState,
    parseFlags: (startIdx) => stateIo.parseFlags(['add-decision', `use ${SECRET}`, '--phase', '1'], startIdx),
    globalDecisionsPath: () => path.join(root, 'decisions.jsonl'),
    appendGlobalDecision: stateIo.appendGlobalDecision,
    readGlobalDecisions: stateIo.readGlobalDecisions,
    PLANNING_DIR: path.join(root, '.planning'),
    PROJECT_ROOT: root,
    RCODE_DIR: rcode,
    STATE_PATH: statePath,
  };

  // parseFlags in dispatch uses deps.parseFlags which closes over subArgs — the real
  // dispatch builds parseFlags from its own subArgs. Call the same way rcode-tools does:
  const parseFlagsFactory = (subArgs) => (startIdx) => stateIo.parseFlags(subArgs, startIdx);

  const addArgs = ['add-decision', `ship with key ${SECRET} and password: hunter2hunter2`, '--phase', '1'];
  const d1 = decisions.dispatch(addArgs, { ...deps, parseFlags: parseFlagsFactory(addArgs) });
  assert.ok(d1.ok);
  assert.ok(d1.redacted >= 2);
  assert.ok(!d1.decision.summary.includes(SECRET));
  assert.ok(!d1.decision.summary.includes('hunter2hunter2'));

  const addBlock = ['add-blocker', `token ${SECRET} blocked deploy`];
  const d2 = decisions.dispatch(addBlock, { ...deps, parseFlags: parseFlagsFactory(addBlock) });
  assert.ok(d2.ok);
  const blockers = deps.readState().blockers;
  assert.ok(blockers.length >= 1);
  assert.ok(!blockers[blockers.length - 1].description.includes(SECRET));
});
