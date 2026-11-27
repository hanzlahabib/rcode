'use strict';
// OPT-20: per-spawn prompt cost is gated, so a fat agent fails CI instead of a bill.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../scripts/token-budget.cjs');

const AGENTS = fs.readdirSync(path.join(__dirname, '..', 'rcode', 'agents')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));

test('every agent has a spawn threshold and the current tree passes the gate', () => {
  const r = B.measure();
  assert.deepStrictEqual(Object.keys(r.spawn).sort(), AGENTS.slice().sort());
  assert.deepStrictEqual(AGENTS.filter((a) => !(a in B.SPAWN_THRESHOLDS)), []);
  assert.deepStrictEqual(B.evaluate(r), []);
});

test('spawn cost counts the agent file plus its one-level @.rcode includes', () => {
  const r = B.measure();
  const raw = Math.ceil(fs.readFileSync(path.join(__dirname, '..', 'rcode', 'agents', 'rcode-debugger.md'), 'utf8').length / 4);
  assert.ok(r.spawn['rcode-debugger'] >= raw);
});

test('a fat agent fails the gate with its id and numbers', () => {
  const r = B.measure(); const id = AGENTS[0];
  r.spawn[id] = B.SPAWN_THRESHOLDS[id] + 1;
  assert.ok(B.evaluate(r).some((f) => f.startsWith(`spawn[${id}] `)));
});

test('a NEW agent without its own threshold fails; a threshold with no agent file fails', () => {
  const r = B.measure();
  r.spawn['rcode-brand-new'] = 100;
  assert.ok(B.evaluate(r).some((f) => /spawn\[rcode-brand-new\] has no threshold/.test(f)));
  const r2 = B.measure(); delete r2.spawn[AGENTS[0]];
  assert.ok(B.evaluate(r2).some((f) => /has a threshold but no agent file/.test(f)));
});

test('broad creep that stays under every individual ceiling still fails the total', () => {
  const r = B.measure();
  for (const id of Object.keys(r.spawn)) r.spawn[id] = B.SPAWN_THRESHOLDS[id];
  const f = B.evaluate(r);
  assert.ok(f.some((x) => /^spawn total /.test(x)), f.join('; '));
  assert.ok(!f.some((x) => /^spawn\[/.test(x)), 'no individual agent exceeded');
});
