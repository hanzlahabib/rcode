/**
 * Tests for the `bash-guard` subcommand in rcode/bin/rcode-hooks.cjs.
 *
 * bash-guard is a PreToolUse:Bash hook: exit 2 blocks the command,
 * exit 0 allows it. Covers issue #742 — enforcing AGENTS.md rules
 * (no unapproved git push, never --force, no --no-verify, no unscoped
 * destructive git/rm) as a hard gate rather than prose.
 *
 * Run: node --test test/bash-guard-hook.test.cjs
 */

const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const HOOK = path.resolve(__dirname, '../rcode/bin/rcode-hooks.cjs');

function runGuard(command, env) {
  const result = spawnSync(process.execPath, [HOOK, 'bash-guard'], {
    encoding: 'utf8',
    input: JSON.stringify({ tool_input: { command } }),
    env: env ? { ...process.env, ...env } : process.env,
  });
  return result.status;
}

const BLOCKED = 2;
const ALLOWED = 0;

test('plain git push is blocked', () => {
  assert.strictEqual(runGuard('git push'), BLOCKED);
  assert.strictEqual(runGuard('git push origin main'), BLOCKED);
});

test('P0-04: the self-typable RCODE_PUSH_OK token no longer authorizes a push', () => {
  assert.strictEqual(runGuard('RCODE_PUSH_OK=1 git push origin main'), BLOCKED);
});

test('git push --force is blocked even with the token', () => {
  assert.strictEqual(runGuard('RCODE_PUSH_OK=1 git push --force'), BLOCKED);
  assert.strictEqual(runGuard('RCODE_PUSH_OK=1 git push --force-with-lease'), BLOCKED);
  assert.strictEqual(runGuard('RCODE_PUSH_OK=1 git push -f origin main'), BLOCKED);
});

test('--no-verify is blocked', () => {
  assert.strictEqual(runGuard('git commit -m "x" --no-verify'), BLOCKED);
});

test('destructive git commands are blocked', () => {
  assert.strictEqual(runGuard('git reset --hard HEAD~1'), BLOCKED);
  assert.strictEqual(runGuard('git clean -fd'), BLOCKED);
});

test('rm -rf outside the allowlist is blocked', () => {
  assert.strictEqual(runGuard('rm -rf /'), BLOCKED);
  assert.strictEqual(runGuard('rm -rf src'), BLOCKED);
  assert.strictEqual(runGuard('rm -rf ../sibling'), BLOCKED);
  assert.strictEqual(runGuard('rm -rf ~/Documents'), BLOCKED);
  // Pin TMPDIR so the assertion holds on any host: with tmpdir at
  // /tmp/claude-1000, /tmp/scratch falls outside the allowlist. Without the
  // pin, hosts where os.tmpdir() is /tmp would see this target as allowed.
  assert.strictEqual(runGuard('rm -rf /tmp/scratch', { TMPDIR: '/tmp/claude-1000' }), BLOCKED);
});

test('rm -rf against safe build/cache paths is allowed', () => {
  assert.strictEqual(runGuard('rm -rf node_modules'), ALLOWED);
  assert.strictEqual(runGuard('rm -rf dist'), ALLOWED);
});

test('ordinary commands are allowed', () => {
  assert.strictEqual(runGuard('git status'), ALLOWED);
  assert.strictEqual(runGuard('ls -la'), ALLOWED);
  assert.strictEqual(runGuard('npm test'), ALLOWED);
});

test('empty command is allowed', () => {
  assert.strictEqual(runGuard(''), ALLOWED);
});

test('substring RCODE_PUSH_OK does not un-gate a push', () => {
  assert.strictEqual(runGuard('echo RCODE_PUSH_OK; git push'), BLOCKED);
  assert.strictEqual(runGuard('git push # RCODE_PUSH_OK'), BLOCKED);
});

test('+-prefixed refspec force-push is blocked', () => {
  assert.strictEqual(runGuard('git push origin +main'), BLOCKED);
  assert.strictEqual(runGuard('RCODE_PUSH_OK=1 git push origin +main'), BLOCKED);
  assert.strictEqual(
    runGuard('git push origin +HEAD:refs/heads/main'),
    BLOCKED
  );
});

test('genuine push needs a human-created approval (see bash-guard-corpus.test.cjs)', () => {
  assert.strictEqual(runGuard('git push origin main'), BLOCKED);
});

test('P4-06: Bash redirect/tee into .rcode/memory is blocked', () => {
  assert.strictEqual(runGuard('echo secret > .rcode/memory/project/stack.md'), BLOCKED);
  assert.strictEqual(runGuard('cat x >> ./.rcode/memory/decisions.md'), BLOCKED);
  assert.strictEqual(runGuard('tee .rcode/memory/distillates/x.md'), BLOCKED);
});

test('P4-06: memory CLI and memory reads stay allowed', () => {
  assert.strictEqual(
    runGuard('node .rcode/bin/rcode-tools.cjs memory append --file project/stack.md --text "ok"'),
    ALLOWED,
  );
  assert.strictEqual(runGuard('cat .rcode/memory/project/stack.md'), ALLOWED);
});
