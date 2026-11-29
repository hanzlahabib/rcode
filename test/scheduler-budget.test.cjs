'use strict';
// P1-04 / P1-07: waves, admission, claim overlap, serialized resources, budgets.
const { test } = require('node:test');
const assert = require('node:assert');
const { computeWaves, admit, claimsOverlap, SchedulerError } = require('../rcode/bin/lib/scheduler.cjs');
const B = require('../rcode/bin/lib/budget.cjs');

const T = (id, o = {}) => ({ id, status: 'ready', depends_on: [], claims: [], resources: [], ...o });

test('golden waves for an acyclic graph', () => {
  const w = computeWaves([{ id: 'c', depends_on: ['a', 'b'] }, { id: 'a' }, { id: 'b' }, { id: 'd', depends_on: ['c'] }, { id: 'e' }]);
  assert.deepStrictEqual(w, [['a', 'b', 'e'], ['c'], ['d']]);
});

test('a dependency cycle is a hard error naming its members', () => {
  assert.throws(() => computeWaves([{ id: 'a', depends_on: ['b'] }, { id: 'b', depends_on: ['a'] }, { id: 'c' }]), (e) => e instanceof SchedulerError && e.code === 'CYCLE' && /a, b/.test(e.message));
  assert.throws(() => computeWaves([{ id: 'a', depends_on: ['a'] }]), /itself/);
  assert.throws(() => computeWaves([{ id: 'a', depends_on: ['zzz'] }]), /unknown task/);
  assert.throws(() => admit({ tasks: [T('a', { depends_on: ['b'] }), T('b', { depends_on: ['a'] })] }), /cycle/);
});

for (const [a, b, want] of [
  ['src/a.ts', 'src/a.ts', true], ['src/auth', 'src/auth/x.ts', true], ['src/a', 'src/ab/x.ts', false],
  ['src/**/*.ts', 'src/deep/x.ts', true], ['src/**/*.ts', 'docs/x.ts', false], ['src/*.ts', 'src/deep/x.ts', false],
  ['src/**', 'src/a/b.js', true], ['src/**/*.ts', 'src/api/**', true], ['lib/**', 'src/**', false], ['**/*.md', 'src', true], ['./src/x', 'src/x', true],
]) test(`claimsOverlap(${a}, ${b}) = ${want}`, () => assert.strictEqual(claimsOverlap(a, b), want));

test('3-plan overlap fixture serialises: only non-overlapping plans are admitted together', () => {
  const r = admit({ max_parallel: 3, tasks: [T('p1', { claims: ['src/auth/**'] }), T('p2', { claims: ['src/auth/login.ts'] }), T('p3', { claims: ['docs/'] })] });
  assert.deepStrictEqual(r.admit, ['p1', 'p3']);
  assert.match(r.deferred.find((d) => d.id === 'p2').reason, /overlaps/);
});

test('claims of already-running tasks block admission', () => {
  const r = admit({ tasks: [T('run', { status: 'claimed', claims: ['src/'] }), T('n', { claims: ['src/x.ts'] }), T('m', { claims: ['lib/y.ts'] })] });
  assert.deepStrictEqual(r.admit, ['m']);
});

test('admission never exceeds max_parallel (property over many shapes)', () => {
  for (let n = 1; n <= 12; n++) for (let cap = 1; cap <= 5; cap++) for (let running = 0; running <= 3; running++) {
    const tasks = [
      ...Array.from({ length: running }, (_, i) => T(`r${i}`, { status: 'claimed', claims: [`run${i}/`] })),
      ...Array.from({ length: n }, (_, i) => T(`t${String(i).padStart(2, '0')}`, { claims: [`dir${i}/`] })),
    ];
    const r = admit({ tasks, max_parallel: cap });
    assert.ok(r.running.length + r.admit.length <= Math.max(cap, running), `n=${n} cap=${cap} running=${running}`);
    if (running < cap) assert.ok(r.running.length + r.admit.length <= cap);
  }
});

test('dependencies: verified by default; reported only when configured', () => {
  const tasks = [T('a', { status: 'reported' }), T('b', { depends_on: ['a'] })];
  assert.deepStrictEqual(admit({ tasks }).admit, []);
  assert.deepStrictEqual(admit({ tasks, dependency_policy: 'reported' }).admit, ['b']);
  assert.deepStrictEqual(admit({ tasks: [T('a', { status: 'verified' }), T('b', { depends_on: ['a'] })] }).admit, ['b']);
});

test('serialized resources (lockfile, migrations): one holder at a time', () => {
  const r = admit({ tasks: [T('x', { resources: ['lockfile'] }), T('y', { resources: ['lockfile'] }), T('z', { resources: ['migrations'] })] });
  assert.deepStrictEqual(r.admit, ['x', 'z']);
  assert.match(r.deferred.find((d) => d.id === 'y').reason, /serialized resource 'lockfile'/);
});

test('low memory caps concurrency at 1; unknown memory does not claim a throttle', () => {
  const tasks = [T('a', { claims: ['a/'] }), T('b', { claims: ['b/'] })];
  assert.strictEqual(admit({ tasks, free_mem_mb: 500 }).admit.length, 1);
  assert.strictEqual(admit({ tasks, free_mem_mb: null }).admit.length, 2);
});

test('expired-lease tasks are re-admittable; deterministic order', () => {
  const r = admit({ tasks: [T('b'), T('a', { status: 'claimed', lease_expired: true })] });
  assert.deepStrictEqual(r.admit, ['a', 'b']);
  assert.deepStrictEqual(admit({ tasks: [T('b'), T('a')] }), admit({ tasks: [T('a'), T('b')] }));
});

test('budget: exceeded, within, and unknown are three different outcomes', () => {
  const budget = { max_spawns: 5, max_wall_ms: 1000, max_tokens: 100000 };
  assert.deepStrictEqual(B.check(budget, { spawns: 3, wall_ms: 10, tokens: 5 }).ok, true);
  const over = B.check(budget, { spawns: 6, wall_ms: 10, tokens: 5 });
  assert.strictEqual(over.ok, false);
  assert.deepStrictEqual(over.exceeded, [{ dimension: 'spawns', limit: 5, used: 6 }]);
  const unk = B.check(budget, { spawns: 1, wall_ms: 1, tokens: null });
  assert.strictEqual(unk.ok, true);
  assert.deepStrictEqual(unk.unknown, ['tokens']);
  assert.strictEqual(unk.remaining.tokens, null, 'unknown is never zero');
});

test('budget: spawn ceiling is enforceable without provider data', () => {
  assert.strictEqual(B.canSpawn({ max_spawns: 2 }, { spawns: 2 }).allowed, false);
  assert.strictEqual(B.canSpawn({ max_spawns: 2 }, { spawns: 1 }).allowed, true);
  assert.strictEqual(B.canSpawn({}, { spawns: 99 }).allowed, true);
});

test('OPT-13: enforceAtGate blocks on wall_ms, leaves tokens unknown, writes telemetry/run-<id>.json', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-budget-gate-'));
  const dispatch = {
    id: 'd-testwall',
    level: 'L1',
    created_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(), // 20 min ago > L1 15 min default
    spawn_count: 0,
    decision: { agents: { max_spawns: 1 }, budget: { max_tokens: 100000 } },
  };
  const over = B.enforceAtGate(root, dispatch);
  assert.strictEqual(over.ok, false);
  assert.ok(over.exceeded.some((e) => e.dimension === 'wall_ms'));
  assert.ok(over.unknown.includes('tokens'), 'tokens stay unknown without cost.jsonl (never treated as zero)');
  const telem = JSON.parse(fs.readFileSync(path.join(root, '.rcode', 'telemetry', 'run-d-testwall.json'), 'utf8'));
  assert.strictEqual(telem.usage.tokens, null);
  const ok = B.enforceAtGate(root, {
    ...dispatch,
    created_at: new Date().toISOString(),
    decision: { agents: { max_spawns: 1 }, budget: { max_wall_ms: 60 * 60 * 1000, max_tokens: 100000 } },
  });
  assert.strictEqual(ok.ok, true);
  assert.ok(ok.unknown.includes('tokens'));
});

test('OPT-13: measured cost.jsonl tokens enforce a max_tokens ceiling (unknown-not-zero still holds when empty)', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-budget-tok-'));
  fs.mkdirSync(path.join(root, '.rcode', 'telemetry'), { recursive: true });
  fs.writeFileSync(path.join(root, '.rcode', 'telemetry', 'cost.jsonl'),
    `${JSON.stringify({ input_tokens: 4000, output_tokens: 2000, total_tokens: 6000 })}\n`);
  const dispatch = {
    id: 'd-tok',
    level: 'L2',
    created_at: new Date().toISOString(),
    spawn_count: 0,
    decision: { agents: { max_spawns: 6 }, budget: { max_tokens: 5000, max_wall_ms: 60 * 60 * 1000 } },
  };
  const r = B.enforceAtGate(root, dispatch);
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.exceeded, [{ dimension: 'tokens', limit: 5000, used: 6000 }]);
  assert.strictEqual(r.unknown.includes('tokens'), false);
});
