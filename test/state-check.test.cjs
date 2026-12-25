'use strict';
// P1-08 (read-only): status derived from artifacts vs state.json.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { check, deriveFromArtifacts } = require('../rcode/bin/lib/state-check.cjs');
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

function planning({ plans = 0, summaries = 0, verification = null }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-sc-'));
  const dir = path.join(root, 'phases', '5-demo'); fs.mkdirSync(dir, { recursive: true });
  for (let i = 1; i <= plans; i++) fs.writeFileSync(path.join(dir, `5-${i}-SPRINT.md`), '---\nsprint: x\n---\n');
  for (let i = 1; i <= summaries; i++) fs.writeFileSync(path.join(dir, `5-${i}-SUMMARY.md`), 'done\n');
  if (verification) fs.writeFileSync(path.join(dir, '5-VERIFICATION.md'), `---\n${verification}\n---\n`);
  return root;
}
const state = (status, extra = {}) => ({ schema_version: 2, phases: [{ number: '5', status, sprints: [] }], ...extra });

for (const [art, want] of [
  [{ plans: 2 }, 'planned'], [{ plans: 2, summaries: 1 }, 'executing'], [{ plans: 2, summaries: 2 }, 'executed'],
  [{ plans: 2, summaries: 2, verification: 'status: passed\nfalsification: upheld' }, 'complete'],
  [{ plans: 2, summaries: 2, verification: 'status: passed' }, 'executed'],
  [{ plans: 2, summaries: 2, verification: 'status: gaps_found\nfalsification: upheld' }, 'executed'],
]) test(`derive ${JSON.stringify(art).slice(0, 60)} -> ${want}`, () => assert.strictEqual(deriveFromArtifacts(planning(art), '5').status, want));

test('matching state and artifacts: no issues', () => {
  const r = check(state('executing'), planning({ plans: 2, summaries: 1 }));
  assert.strictEqual(r.matching, 1); assert.strictEqual(r.with_issues, 0);
});

test('a state that claims more than the artifacts show is reported', () => {
  const r = check(state('complete'), planning({ plans: 2, summaries: 1 }));
  assert.match(r.phases[0].issues[0], /state says 'complete', artifacts say 'executing'/);
});

test('complete with all summaries but no passing verification is legacy_unverified (reported, not rewritten)', () => {
  const r = check(state('complete'), planning({ plans: 1, summaries: 1 }));
  assert.strictEqual(r.legacy_unverified, 1);
  assert.match(r.phases[0].issues[0], /legacy_unverified/);
});

test('non-canonical status names are flagged with their canonical alias', () => {
  const r = check(state('in_progress'), planning({ plans: 2, summaries: 1 }));
  assert.strictEqual(r.non_canonical_status, 1);
  assert.match(r.phases[0].issues.join(), /alias of 'executing'/);
  assert.strictEqual(r.phases[0].match, true, 'the alias still matches its derived status');
});

test('a phase with no directory cannot be derived and is reported, not guessed', () => {
  const r = check({ schema_version: 2, phases: [{ number: '99', status: 'planned' }] }, planning({ plans: 1 }));
  assert.match(r.phases[0].issues[0], /no phase directory/);
  assert.strictEqual(r.phases[0].derived_status, null);
});

test('structural divergence: top-level sprints[]/plans and old schema_version', () => {
  const r = check({ schema_version: 1, sprints: [], plans: 3, phases: [{ number: '5', status: 'planned', sprints: [] }] }, planning({ plans: 1 }));
  assert.strictEqual(r.structural.length, 3);
});

test('real repo files: the checker runs on a copy of this repo\'s own state.json and .planning', () => {
  const real = path.join(__dirname, '..', '.rcode', 'state.json');
  const planningDir = path.join(__dirname, '..', '.planning');
  if (!fs.existsSync(real) || !fs.existsSync(planningDir)) return;
  const st = JSON.parse(fs.readFileSync(real, 'utf8'));
  const r = check(st, planningDir);
  assert.strictEqual(r.phases_checked, st.phases.length);
  assert.ok(Number.isInteger(r.matching) && Number.isInteger(r.legacy_unverified));
  assert.ok(r.with_issues + r.matching >= 0);
});

test('CLI: state-check is read-only', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-sc-')); fs.mkdirSync(path.join(root, '.rcode'));
  const sp = path.join(root, '.rcode', 'state.json'); fs.writeFileSync(sp, JSON.stringify(state('completed'))); // legacy alias that readState() would silently rewrite
  fs.mkdirSync(path.join(root, '.planning', 'phases', '5-demo'), { recursive: true });
  const before = fs.readFileSync(sp, 'utf8'); const mtime = fs.statSync(sp).mtimeMs;
  const r = spawnSync(process.execPath, [TOOLS, 'state-check'], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.strictEqual(out.non_canonical_status, 1);
  assert.strictEqual(out.mode, 'checker_only');
  assert.ok(JSON.parse(fs.readFileSync(sp, 'utf8')).phases[0].status === 'completed', 'legacy alias must not be migrated by a read-only check');
  assert.strictEqual(fs.readFileSync(sp, 'utf8'), before);
  assert.strictEqual(fs.statSync(sp).mtimeMs, mtime);
});

test('proposed_rewrites lists mismatch but skips legacy_unverified', () => {
  const mismatch = check(state('complete'), planning({ plans: 2, summaries: 1 }));
  assert.strictEqual(mismatch.mode, 'checker_only');
  assert.strictEqual(mismatch.aligned, false);
  assert.strictEqual(mismatch.proposed_rewrites.length, 1);
  assert.deepStrictEqual(mismatch.proposed_rewrites[0], { phase: '5', from: 'complete', to: 'executing' });

  const legacy = check(state('complete'), planning({ plans: 1, summaries: 1 }));
  assert.strictEqual(legacy.legacy_unverified, 1);
  assert.deepStrictEqual(legacy.proposed_rewrites, []);
});
