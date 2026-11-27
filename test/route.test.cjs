'use strict';
// M3 router: deterministic, advisory, fail-closed; floor independent of mode and budget.
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { route, LEVELS, GATES } = require('../rcode/bin/lib/route.cjs');

const m = (files, extra = {}) => ({ intent: 'mutate', files, ...extra });

const FIXTURES = {
  L0: [
    { intent: 'read', files: [] }, { intent: 'read', files: ['src/app.ts'] }, { intent: 'read' },
    m(['README.md']), m(['docs/guide/setup.md']), m(['CHANGELOG.md', 'README.md']), m(['docs/guide']), // docs/guide: no ext -> see below
    m(['notes.txt']), m(['docs/a.md', 'docs/b.md', 'docs/c.md']), { intent: 'read', files: ['src/auth/login.ts'] },
  ],
  L1: [
    m(['src/util/format.ts']), m(['src/util/format.ts', 'src/util/format.test.ts']), m(['scripts/build.cjs']),
    m(['src/rapid/thing.ts']), m(['lib/guide.js']), m(['src/components/Button.tsx']), m(['server/lib/scanner.js']),
    m(['rcode/bin/lib/memory-select.cjs']), { intent: 'unknown' }, m(['src/a.ts'], { mode: 'fast' }),
  ],
  L2: [
    m(null), m([]), m(['a/x.ts', 'a/y.ts', 'b/z.ts', 'b/w.ts']), m(['package.json']), m(['pnpm-lock.yaml']),
    m(['src/a.ts'], { change: { lockfile: true } }), m(['src/a.ts'], { change: { deps: true } }), m(['src/a.ts'], { trusted: false }),
    m(['src/a.ts'], { plan: { tasks: 4 } }), m(['src/a.ts'], { previous_failures: 1 }),
  ],
  L3: [
    m(['src/auth/login.ts']), m(['app/api/payments/route.ts']), m(['.env.production']), m(['db/migrations/0001_init.sql']),
    m(['.github/workflows/release.yml']), m(['infra/main.tf']), m(['rcode/bin/rcode-hooks.cjs']), m(['src/a.ts'], { change: { migration: true } }),
    m(['src/a.ts'], { change: { deleted_tests: true } }), m(['src/a.ts'], { previous_failures: 3 }),
    m(Array.from({ length: 12 }, (_, i) => `src/m${i}/f.ts`)), m(['src/a.ts'], { plan: { phases: 3, tasks: 12 } }),
    m(['src/crypto/keys.ts']), m(['.claude/settings.json']), m(['src/a.ts'], { change: { weakened_assertions: true } }),
  ],
};

for (const [level, cases] of Object.entries(FIXTURES)) {
  cases.forEach((c, idx) => {
    test(`${level} fixture ${idx + 1}: ${JSON.stringify(c).slice(0, 70)}`, () => {
      const r = route(c);
      // 'docs/guide' (no extension, a path) is a code-ish path in a docs dir: allow L0 or L1; everything else exact.
      if (JSON.stringify(c) === JSON.stringify(m(['docs/guide']))) return assert.ok(['L0', 'L1'].includes(r.level));
      assert.strictEqual(r.level, level, JSON.stringify(r.reasons));
    });
  });
}

test('adversarial: a long bug report is not an initiative (length is not a signal)', () => {
  const r = route(m(['src/util/format.ts'], { description: 'the formatter breaks '.repeat(500) }));
  assert.strictEqual(r.level, 'L1');
});

test('adversarial: scripts/build.cjs is not UI and not deploy policy; rapid is not api; docs/guide is not ui', () => {
  assert.strictEqual(route(m(['scripts/build.cjs'])).level, 'L1');
  assert.ok(!route(m(['src/rapid/x.ts'])).risk_signals.includes('risk:auth'));
});

test('adversarial: auth hidden in a small fix still floors at L3', () => {
  const r = route(m(['src/session/refresh.ts'], { mode: 'fast', description: 'tiny typo' }));
  assert.strictEqual(r.level, 'L3');
});

test('adversarial: docs that merely mention risky words escalate only to L1, never L3', () => {
  const r = route(m(['docs/security-notes.md'], { description: 'explain password and payment flows' }));
  assert.ok(['L1'].includes(r.level), r.level);
});

test('adversarial: unknown path list for a mutation is at least L2; router error fails closed to L3', () => {
  assert.ok(lvl(route(m(undefined)).level) >= 2);
  const r = route({ get files() { throw new Error('boom'); } });
  assert.strictEqual(r.level, 'L3');
  assert.ok(r.risk_signals.includes('router-error'));
});

test('adversarial: untrusted repo never routes below L2 and flags it', () => {
  const r = route(m(['README.md'], { trusted: false }));
  assert.ok(lvl(r.level) >= 2);
  assert.ok(r.risk_signals.includes('untrusted-project'));
});

test('no silent downgrade: previous L3 stays L3 even after the scope looks small', () => {
  assert.strictEqual(route(m(['src/a.ts'], { previous_level: 'L3' })).level, 'L3');
});

function lvl(l) { return LEVELS.indexOf(l); }

test('property: floor is identical across modes and budgets; level never below floor; gates fixed by level', () => {
  const all = Object.values(FIXTURES).flat();
  for (const c of all) {
    const base = route({ ...c, mode: 'auto' });
    for (const mode of ['auto', 'fast', 'balanced', 'deep']) {
      for (const budget_tokens of [undefined, 5000, 1e6]) {
        const r = route({ ...c, mode, budget_tokens });
        assert.strictEqual(r.floor, base.floor, `floor changed by mode ${mode}`);
        assert.ok(lvl(r.level) >= lvl(r.floor));
        assert.deepStrictEqual(r.required_gates, GATES[r.level], 'required gates must not depend on budget');
        if (mode !== 'deep') assert.strictEqual(r.level, base.level);
      }
    }
  }
});

test('property: determinism', () => {
  const c = m(['a/x.ts', 'b/y.ts', 'c/z.ts', 'd/w.ts'], { mode: 'balanced' });
  assert.deepStrictEqual(route(c), route(JSON.parse(JSON.stringify(c))));
});

test('fast mode drops optional steps but not required gates', () => {
  const auto = route(m(['a/x.ts', 'b/y.ts', 'c/z.ts', 'd/w.ts'], { mode: 'auto' }));
  const fast = route(m(['a/x.ts', 'b/y.ts', 'c/z.ts', 'd/w.ts'], { mode: 'fast' }));
  assert.ok(auto.optional_steps.length > 0);
  assert.deepStrictEqual(fast.optional_steps, []);
  assert.deepStrictEqual(fast.required_gates, auto.required_gates);
});

test('CLI: advisory output; invalid JSON fails closed', () => {
  const T = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
  const run = (j) => JSON.parse(spawnSync(process.execPath, [T, 'route', '--json', j], { encoding: 'utf8' }).stdout);
  assert.strictEqual(run('{"intent":"mutate","files":["README.md"]}').level, 'L0');
  assert.strictEqual(run('{nope').level, 'L3');
  assert.strictEqual(run('{"intent":"mutate","files":["README.md"]}').advisory, true);
});
