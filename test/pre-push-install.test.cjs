'use strict';
// P0-04/P0-06: the installer registers a real git pre-push hook; real `git push` to a local bare remote.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'cli', 'index.js');
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });

function fixture() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-pph-'));
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ppr-')));
  const remote = path.join(root, 'remote.git'); fs.mkdirSync(remote);
  git(remote, 'init', '-q', '--bare');
  const proj = path.join(root, 'proj'); fs.mkdirSync(proj);
  git(proj, 'init', '-q'); git(proj, 'symbolic-ref', 'HEAD', 'refs/heads/feat/a');
  git(proj, 'config', 'user.email', 't@e.t'); git(proj, 'config', 'user.name', 'T'); git(proj, 'config', 'commit.gpgsign', 'false');
  git(proj, 'remote', 'add', 'origin', remote);
  fs.writeFileSync(path.join(proj, 'f.txt'), '1\n'); git(proj, 'add', 'f.txt'); git(proj, 'commit', '-qm', 'chore: seed');
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: proj, env: { ...process.env, HOME: home }, encoding: 'utf8' });
  assert.strictEqual(run('install', proj, '--yes', '--profile', 'minimal').status, 0);
  return { proj, remote, run, hookPath: path.join(proj, '.git', 'hooks', 'pre-push') };
}
const approve = (f) => spawnSync(process.execPath, [path.join(f.proj, '.rcode', 'bin', 'rcode-hooks.cjs'), 'approve-push'], { cwd: f.proj, encoding: 'utf8' });
const push = (f, ...extra) => git(f.proj, 'push', ...extra, 'origin', 'feat/a');
const remoteHas = (f) => git(f.remote, 'branch', '--list', 'feat/a').stdout.trim() !== '';
const nextCommit = (f, n) => { fs.writeFileSync(path.join(f.proj, 'f.txt'), `${n}\n`); git(f.proj, 'commit', '-qam', `chore: c${n}`); };

test('install registers a pre-push hook that points at the rcode approval check', () => {
  const f = fixture();
  const hook = fs.readFileSync(f.hookPath, 'utf8');
  assert.match(hook, /rcode-managed pre-push block/);
  assert.match(hook, /rcode-hooks\.cjs pre-push/);
  assert.ok(fs.statSync(f.hookPath).mode & 0o111, 'executable');
});

test('a real git push is BLOCKED without an approval and nothing reaches the remote', () => {
  const f = fixture();
  const r = push(f);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /approval|approve-push/);
  assert.strictEqual(remoteHas(f), false);
});

test('after the human approves THIS commit, the push goes through; the approval is single-use', () => {
  const f = fixture();
  const a = approve(f); assert.strictEqual(a.status, 0, a.stderr);
  const r = push(f); assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(remoteHas(f), true);
  nextCommit(f, 2);
  assert.notStrictEqual(push(f).status, 0, 'a new commit needs a new approval (and the old one was consumed)');
});

test('an approval for an OLD commit does not authorize a newer one', () => {
  const f = fixture();
  approve(f); nextCommit(f, 2);
  const r = push(f); assert.notStrictEqual(r.status, 0);
  assert.strictEqual(remoteHas(f), false);
});

test('a human can still bypass with git push --no-verify (the bash-guard forbids this for agents)', () => {
  const f = fixture();
  assert.strictEqual(push(f, '--no-verify').status, 0);
  assert.strictEqual(remoteHas(f), true);
});

test('reinstall is idempotent: exactly one rcode block', () => {
  const f = fixture();
  assert.strictEqual(f.run('install', f.proj, '--yes', '--profile', 'minimal').status, 0);
  assert.strictEqual((fs.readFileSync(f.hookPath, 'utf8').match(/rcode-managed pre-push block/g) || []).length, 1);
});

test('a user-written pre-push hook is appended to, preserved byte-for-byte, and restored on uninstall', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-pph-'));
  const proj = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ppu-')));
  git(proj, 'init', '-q');
  const mine = '#!/bin/sh\necho "my own pre-push check"\n';
  fs.mkdirSync(path.join(proj, '.git', 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(proj, '.git', 'hooks', 'pre-push'), mine, { mode: 0o755 });
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: proj, env: { ...process.env, HOME: home }, encoding: 'utf8' });
  assert.strictEqual(run('install', proj, '--yes', '--profile', 'minimal').status, 0);
  const installed = fs.readFileSync(path.join(proj, '.git', 'hooks', 'pre-push'), 'utf8');
  assert.ok(installed.startsWith(mine), 'user content untouched and first');
  assert.match(installed, /rcode-managed pre-push block/);
  assert.strictEqual(run('uninstall', '--yes').status, 0);
  assert.strictEqual(fs.readFileSync(path.join(proj, '.git', 'hooks', 'pre-push'), 'utf8'), mine, 'restored exactly');
});

test('uninstall removes a pre-push hook that contained only the rcode block', () => {
  const f = fixture();
  assert.strictEqual(f.run('uninstall', '--yes').status, 0);
  assert.ok(!fs.existsSync(f.hookPath));
});

test('the hook never consumes an approval for a push it could not see (empty stdin)', () => {
  const f = fixture();
  approve(f);
  const r = spawnSync(process.execPath, [path.join(f.proj, '.rcode', 'bin', 'rcode-hooks.cjs'), 'pre-push'], { cwd: f.proj, input: '', encoding: 'utf8' });
  assert.strictEqual(r.status, 0);
  assert.match(r.stderr, /no ref data/);
  assert.ok(fs.existsSync(path.join(f.proj, '.rcode', 'approvals', 'push.json')), 'approval still intact');
});

test('--no-git-hooks style opt-out and global installs do not register the hook', () => {
  const { ensureRcodePrePushHook } = require('../cli/lib/install-hooks.cjs');
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ppo-')); git(proj, 'init', '-q');
  assert.strictEqual(ensureRcodePrePushHook(proj, { gitHooks: false }).action, 'skipped-flag');
  assert.ok(!fs.existsSync(path.join(proj, '.git', 'hooks', 'pre-push')));
  assert.strictEqual(ensureRcodePrePushHook(os.tmpdir(), {}).action, 'skipped-no-git');
});
