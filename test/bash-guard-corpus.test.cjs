'use strict';
// P0-04: command corpus + approval flow for bash-guard v2.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOOK = path.resolve(__dirname, '../rcode/bin/rcode-hooks.cjs');
const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });

function repo() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-guard-')));
  git(root, 'init', '-q'); git(root, 'symbolic-ref', 'HEAD', 'refs/heads/feat/a');
  git(root, 'config', 'user.email', 't@e.t'); git(root, 'config', 'user.name', 'T'); git(root, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, 'f'), '1'); git(root, 'add', 'f'); git(root, 'commit', '-qm', 'chore: seed');
  return root;
}
const guard = (command, cwd) => spawnSync(process.execPath, [HOOK, 'bash-guard'],
  { cwd, encoding: 'utf8', input: JSON.stringify({ tool_input: { command } }) });
const hooks = (cwd, ...a) => spawnSync(process.execPath, [HOOK, ...a], { cwd, encoding: 'utf8' });

const MUST_BLOCK = [
  'git push', 'git push origin main', 'git -C . push', 'git -C /tmp/x push origin main', 'git -c user.name=x push',
  'git --git-dir=.git push', 'git --no-pager push', 'git push -f', 'git push -fu origin x', 'git push --force-with-lease',
  'git push origin +main', 'git push --mirror', 'git push --delete origin x', 'git push origin :old',
  'echo hi && git push', 'git status; git push', 'bash -c "git push"', 'sh -c \'git -C . push\'', 'eval "git push"',
  'echo $(git push)', 'FOO=1 git push', 'RCODE_PUSH_OK=1 git push', 'sudo git push', 'env GIT_TRACE=1 git push',
  'git branch -D old', 'git branch -d -f old', 'git worktree remove --force ../w', 'git worktree remove -f ../w',
  'git checkout -- .', 'git checkout .', 'git restore .', 'git stash drop', 'git stash clear',
  'git reset --hard HEAD~1', 'git clean -fd', 'git clean -fdx', 'git commit -n -m x', 'git commit -m x --no-verify',
  'git -c core.hooksPath=/dev/null commit -m x', 'gh pr merge 12', 'gh pr merge --squash', 'npm publish', 'pnpm publish --access public',
  'yarn publish', 'vercel --prod', 'gh release create v1', 'rm -rf /', 'rm -rf src', 'git push "unterminated',
];
const MUST_ALLOW = [
  'git status', 'git log --oneline -5', 'git diff', 'git -C . status', 'git -c color.ui=never log', 'git branch', 'git branch -d merged',
  'git checkout feat/x', 'git checkout -b feat/y', 'git restore --staged f', 'git stash', 'git stash list', 'git stash pop',
  'git add f', 'git commit -m "docs: mention --no-verify is banned"', 'echo "git push"', 'git commit -m "fix: git push docs"',
  'ls -la', 'npm test', 'pnpm install', 'npm run build', 'node --test', 'gh pr view 3', 'gh pr list', 'rm -rf node_modules', 'rm file.txt',
  'vercel', 'vercel ls', 'git fetch', 'git pull --ff-only', 'cat package.json | head', 'grep -rn push src',
];

const cwd = repo();
for (const c of MUST_BLOCK) test(`blocks: ${c}`, () => assert.strictEqual(guard(c, cwd).status, 2, c));
for (const c of MUST_ALLOW) test(`allows: ${c}`, () => assert.strictEqual(guard(c, cwd).status, 0, c));

test('P0-04: approval bound to branch+SHA authorizes exactly that push', () => {
  const r = repo();
  assert.strictEqual(guard('git push origin feat/a', r).status, 2);
  const ap = hooks(r, 'approve-push');
  assert.strictEqual(ap.status, 0, ap.stderr);
  assert.strictEqual(guard('git push origin feat/a', r).status, 0);
  assert.strictEqual(guard('git push --force origin feat/a', r).status, 2, 'force never allowed by approval');
  // new commit => approval no longer matches HEAD
  fs.writeFileSync(path.join(r, 'f'), '2'); git(r, 'commit', '-qam', 'chore: two');
  const blocked = guard('git push origin feat/a', r);
  assert.strictEqual(blocked.status, 2);
  assert.match(blocked.stderr, /bound to/);
});

test('P0-04-C03: expired approval is denied', () => {
  const r = repo();
  hooks(r, 'approve-push');
  const file = path.join(r, '.rcode', 'approvals', 'push.json');
  const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
  rec.expires_at = new Date(Date.now() - 1000).toISOString();
  fs.writeFileSync(file, JSON.stringify(rec));
  const res = guard('git push', r);
  assert.strictEqual(res.status, 2);
  assert.match(res.stderr, /expired/);
});

test('approval for another branch is denied', () => {
  const r = repo();
  hooks(r, 'approve-push');
  git(r, 'checkout', '-q', '-b', 'feat/other');
  assert.strictEqual(guard('git push', r).status, 2);
});

test('legacy RCODE_PUSH_OK only works when config opts in, with a deprecation warning', () => {
  const r = repo();
  fs.writeFileSync(path.join(r, '.rcode', 'config.yaml'), 'hooks:\n  bash_guard:\n    legacy_token: true\n');
  const res = guard('RCODE_PUSH_OK=1 git push origin feat/a', r);
  assert.strictEqual(res.status, 0);
  assert.match(res.stderr, /deprecated/);
});

test('P0-04: pre-push hook rejects without approval and consumes it once', () => {
  const r = repo();
  const head = git(r, 'rev-parse', 'HEAD').stdout.trim();
  const line = `refs/heads/feat/a ${head} refs/heads/feat/a ${'0'.repeat(40)}\n`;
  const run = () => spawnSync(process.execPath, [HOOK, 'pre-push'], { cwd: r, input: line, encoding: 'utf8' });
  assert.strictEqual(run().status, 1);
  hooks(r, 'approve-push');
  assert.strictEqual(run().status, 0);
  assert.strictEqual(run().status, 1, 'approval is single use');
});

test('P0-04-C05: guard crash on a protected command fails closed (exit 2)', () => {
  const r = spawnSync(process.execPath, [HOOK, 'bash-guard'], {
    cwd: repo(), encoding: 'utf8', input: JSON.stringify({ tool_input: { command: 'git push' } }),
    env: { ...process.env, RCODE_TEST_GUARD_CRASH: '1' },
  });
  assert.strictEqual(r.status, 2);
});
