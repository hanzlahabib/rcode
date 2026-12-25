'use strict';
// P0-05: `rcode-tools commit` refuses protected branches and detached HEAD itself.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });

function repo(branch) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-commit-'));
  git(root, 'init', '-q');
  git(root, 'symbolic-ref', 'HEAD', `refs/heads/${branch}`);
  git(root, 'config', 'user.email', 't@example.test');
  git(root, 'config', 'user.name', 'T');
  git(root, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, 'a.txt'), '1\n');
  git(root, 'add', 'a.txt');
  git(root, 'commit', '-q', '-m', 'chore: seed');
  fs.writeFileSync(path.join(root, 'a.txt'), '2\n');
  return root;
}
const commit = (root, ...extra) => spawnSync(process.execPath,
  [TOOLS, 'commit', 'fix(test): change a', ...extra, '--files', 'a.txt'],
  { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });

test('P0-05-C01: commit on main is refused and nothing is committed', () => {
  const root = repo('main');
  const r = commit(root);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr + r.stdout, /protected branch 'main'/);
  assert.strictEqual(git(root, 'log', '--oneline').stdout.trim().split('\n').length, 1);
});

test('feature branch commits normally', () => {
  const root = repo('main');
  git(root, 'checkout', '-q', '-b', 'feat/x');
  const r = commit(root);
  assert.strictEqual(r.status, 0, r.stderr);
});

test('explicit consent records an event', () => {
  const root = repo('master');
  const r = commit(root, '--allow-protected-branch');
  assert.strictEqual(r.status, 0, r.stderr);
  const ev = fs.readFileSync(path.join(root, '.rcode', 'consent-events.jsonl'), 'utf8');
  assert.match(ev, /protected-branch-commit/);
});

test('P0-05-C06: detached HEAD is refused', () => {
  const root = repo('feat/y');
  git(root, 'checkout', '-q', '--detach');
  assert.notStrictEqual(commit(root).status, 0);
});

test('workflow.protected_branches override is honoured', () => {
  const root = repo('release');
  fs.writeFileSync(path.join(root, '.rcode', 'config.yaml'), 'workflow:\n  protected_branches: release,prod\n');
  assert.notStrictEqual(commit(root).status, 0);
});
