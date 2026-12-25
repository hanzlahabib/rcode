'use strict';
// P1-06: real-git preflight / merge / cleanup. No auto-resolve, no force, ancestry before removal.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const W = require(path.join(lib, 'wave-merge.cjs'));
const L = require(path.join(lib, 'run-ledger.cjs'));
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); return r.stdout.trim(); };
function repo() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-wm-')));
  git(root, 'init', '-q'); git(root, 'config', 'user.email', 't@e.t'); git(root, 'config', 'user.name', 'T'); git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'symbolic-ref', 'HEAD', 'refs/heads/integration');
  fs.writeFileSync(path.join(root, 'shared.txt'), 'base\n'); fs.writeFileSync(path.join(root, 'STATE.md'), 'state\n');
  git(root, 'add', '.'); git(root, 'commit', '-qm', 'chore: seed');
  return root;
}
function branch(root, name, files) {
  git(root, 'checkout', '-q', '-b', name, 'integration');
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), body); }
  git(root, 'add', '.'); git(root, 'commit', '-qm', `feat: ${name}`);
  git(root, 'checkout', '-q', 'integration');
}
const runDirFor = (root) => L.startRun(root, 'r1').dir;

test('P1-06-C01: clean disjoint branches merge and ancestry is proven; cleanup removes the branch', () => {
  const root = repo(); const dir = runDirFor(root);
  branch(root, 'w1', { 'a/one.txt': '1\n' }); branch(root, 'w2', { 'b/two.txt': '2\n' });
  for (const b of ['w1', 'w2']) {
    const r = W.merge(root, b, { message: `chore: merge ${b}`, runDir: dir });
    assert.strictEqual(r.result, 'merged', JSON.stringify(r));
    assert.strictEqual(r.ancestry_proven, true);
  }
  assert.ok(fs.existsSync(path.join(root, 'a/one.txt')) && fs.existsSync(path.join(root, 'b/two.txt')));
  assert.strictEqual(W.cleanup(root, 'w1', { runDir: dir }).removed, true);
  assert.strictEqual(git(root, 'branch', '--list', 'w1'), '');
  assert.deepStrictEqual(L.readEvents(dir).events.filter((e) => e.type === 'wave_merge').map((e) => `${e.phase}:${e.result}`), ['merge:merged', 'merge:merged', 'cleanup:removed']);
});

test('P1-06-C02: conflicting file -> merge aborted, both branches and a clean tree preserved, ledger event', () => {
  const root = repo(); const dir = runDirFor(root);
  branch(root, 'w1', { 'shared.txt': 'from w1\n' });
  fs.writeFileSync(path.join(root, 'shared.txt'), 'from integration\n'); git(root, 'commit', '-qam', 'fix: integration edit');
  const head = git(root, 'rev-parse', 'HEAD');
  const r = W.merge(root, 'w1', { runDir: dir });
  assert.strictEqual(r.result, 'conflict');
  assert.deepStrictEqual(r.files, ['shared.txt']);
  assert.strictEqual(git(root, 'rev-parse', 'HEAD'), head, 'integration untouched');
  assert.strictEqual(git(root, 'status', '--porcelain', '--', ':!.rcode'), '', 'tree clean after abort');
  assert.ok(git(root, 'rev-parse', 'w1'), 'worker branch kept');
  assert.ok(L.readEvents(dir).events.some((e) => e.type === 'wave_merge' && e.result === 'conflict'));
});

test('P1-06-C04: dirty integration workspace is refused', () => {
  const root = repo(); branch(root, 'w1', { 'a.txt': '1\n' });
  fs.writeFileSync(path.join(root, 'shared.txt'), 'dirty\n');
  const r = W.merge(root, 'w1');
  assert.strictEqual(r.result, 'refused');
  assert.match(r.reason, /dirty/);
});

test('protected target branches are refused; unknown branch refused', () => {
  const root = repo(); git(root, 'checkout', '-q', '-b', 'main'); branch(root, 'w1', { 'a.txt': '1\n' });
  git(root, 'checkout', '-q', 'main');
  assert.match(W.merge(root, 'w1').reason, /protected/);
  git(root, 'checkout', '-q', 'integration');
  assert.match(W.merge(root, 'nope').reason, /unknown branch/);
});

test('P1-06-C06: cleanup of an UNMERGED branch is denied and nothing is removed', () => {
  const root = repo(); branch(root, 'w1', { 'a.txt': '1\n' });
  const r = W.cleanup(root, 'w1');
  assert.strictEqual(r.removed, false);
  assert.ok(git(root, 'rev-parse', 'w1'));
});

test('orchestrator-owned files are restored before the merge commit', () => {
  const root = repo(); branch(root, 'w1', { 'STATE.md': 'worker clobbered state\n', 'a.txt': '1\n' });
  const r = W.merge(root, 'w1', { ownedFiles: ['STATE.md'] });
  assert.strictEqual(r.result, 'merged');
  assert.strictEqual(fs.readFileSync(path.join(root, 'STATE.md'), 'utf8'), 'state\n');
  assert.ok(fs.existsSync(path.join(root, 'a.txt')));
});

test('merging an already-merged branch is a no-op, not an error', () => {
  const root = repo(); branch(root, 'w1', { 'a.txt': '1\n' });
  W.merge(root, 'w1');
  assert.strictEqual(W.merge(root, 'w1').result, 'already_merged');
});

test('worktree removal does not force: a worktree with changes survives', () => {
  const root = repo(); branch(root, 'w1', { 'a.txt': '1\n' }); W.merge(root, 'w1');
  const wt = path.join(path.dirname(root), `wt-${path.basename(root)}`);
  git(root, 'worktree', 'add', '-q', wt, 'w1');
  fs.writeFileSync(path.join(wt, 'precious.txt'), 'unsaved\n');
  assert.throws(() => W.cleanup(root, 'w1', { worktree: wt }), /git worktree failed/);
  assert.ok(fs.existsSync(path.join(wt, 'precious.txt')));
});

test('preflight reports dirty files, HEAD and stash refs; ignores .rcode bookkeeping', () => {
  const root = repo(); fs.mkdirSync(path.join(root, '.rcode')); fs.writeFileSync(path.join(root, '.rcode', 'x'), '1');
  assert.strictEqual(W.preflight(root).clean, true);
  fs.writeFileSync(path.join(root, 'shared.txt'), 'changed\n');
  const p = W.preflight(root);
  assert.deepStrictEqual(p.dirty, ['shared.txt']);
  assert.match(p.head_sha, /^[0-9a-f]{40}$/);
});

test('CLI: wave preflight returns the JSON envelope', () => {
  const root = repo();
  const r = spawnSync(process.execPath, [TOOLS, 'wave', 'preflight'], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
  const env = JSON.parse(r.stdout);
  assert.strictEqual(env.ok, true);
  assert.strictEqual(env.data.clean, true);
});
