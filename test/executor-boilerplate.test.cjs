'use strict';
// OPT-07: commit-lock, worktree check-base, and the short Task-prompt fragment that replaced ~7.7KB of inline boilerplate.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const eb = require('../rcode/bin/lib/executor-boilerplate.cjs');
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const WAVES = path.join(__dirname, '..', 'rcode', 'workflows', 'execute-waves.md');

function tmpProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-eb-'));
  fs.mkdirSync(path.join(root, '.rcode'), { recursive: true });
  return root;
}

test('commit-lock acquire/release/status round-trip', () => {
  const root = tmpProject();
  assert.equal(eb.status(root).held, false);
  const a = eb.acquire(root, { sleepFn: () => {} });
  assert.equal(a.ok, true);
  assert.equal(eb.status(root).held, true);
  assert.equal(eb.release(root).released, true);
  assert.equal(eb.status(root).held, false);
  assert.equal(eb.release(root).released, false, 'idempotent release');
});

test('commit-lock breaks a stale lock and refuses a fresh held lock after timeout', () => {
  const root = tmpProject();
  const dir = path.join(root, eb.LOCK_REL);
  fs.mkdirSync(dir);
  // Backdate mtime so age > staleS.
  const old = new Date(Date.now() - 400_000);
  fs.utimesSync(dir, old, old);
  const a = eb.acquire(root, { staleS: 300, maxWaitS: 2, sleepFn: () => {} });
  assert.equal(a.ok, true);
  assert.equal(a.broke_stale, true);
  eb.release(root);

  fs.mkdirSync(dir);
  const clock = { t: Date.now() };
  const fail = eb.acquire(root, {
    maxWaitS: 1,
    staleS: 10_000,
    now: () => clock.t,
    sleepFn: () => { clock.t += 600; },
  });
  assert.equal(fail.ok, false);
  assert.match(fail.error, /within 1s/);
});

test('worktree check-base reports correct and repairs a wrong base via soft reset', () => {
  const calls = [];
  const exec = (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'rev-parse' && args[1] === 'HEAD') {
      // First call: wrong head; after reset: expected.
      const resets = calls.filter((c) => c[1] === 'reset').length;
      return resets ? 'abc1234eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' : 'deadbeefdeadbeefdeadbeefdeadbeefdeadbee';
    }
    if (args[0] === 'merge-base') return '1111111111111111111111111111111111111111';
    if (args[0] === 'reset') return '';
    throw new Error(`unexpected git ${args.join(' ')}`);
  };
  const expected = 'abc1234eeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  const wrong = eb.checkWorktreeBase('/tmp/proj', expected, { exec });
  assert.equal(wrong.ok, true);
  assert.equal(wrong.corrected, true);
  assert.ok(calls.some((c) => c[1] === 'reset' && c[2] === '--soft' && c[3] === expected));

  const execOk = (cmd, args) => {
    if (args[0] === 'rev-parse') return expected;
    if (args[0] === 'merge-base') return expected;
    throw new Error('unexpected');
  };
  const ok = eb.checkWorktreeBase('/tmp/proj', expected, { exec: execOk });
  assert.equal(ok.correct, true);
  assert.equal(ok.corrected, false);
});

test('worktree check-base rejects a missing or malformed expected SHA', () => {
  assert.equal(eb.checkWorktreeBase('/tmp', null).ok, false);
  assert.equal(eb.checkWorktreeBase('/tmp', 'not-a-sha').ok, false);
});

test('prompt-boilerplate is far smaller than the old inline blocks and names the CLI', () => {
  const text = eb.promptBoilerplate({ mode: 'parallel', expectedBase: 'abc1234' });
  assert.ok(text.length < 1500, `fragment is ${text.length} B — must stay small`);
  assert.match(text, /worktree check-base --expected abc1234/);
  assert.match(text, /commit-lock acquire/);
  assert.match(text, /commit-lock release/);
  assert.match(text, /done_field_protocol/);
  assert.doesNotMatch(text, /LOCK_DIR=/);
  assert.doesNotMatch(text, /while ! mkdir/);
  const seq = eb.promptBoilerplate({ mode: 'sequential' });
  assert.doesNotMatch(seq, /commit-lock acquire/);
  assert.match(seq, /SEQUENTIAL/);
});

test('CLI: commit-lock, worktree, and executor prompt-boilerplate', () => {
  const root = tmpProject();
  // Point tools at a fake project by running from root (assertCwdMatchesProjectRoot uses cwd).
  // Use the real repo for CLI smoke — commit-lock only needs .rcode/.
  const run = (args) => spawnSync(process.execPath, [TOOLS, ...args], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
  });

  // Clean any leftover lock from a previous interrupted test on this repo.
  try { fs.rmdirSync(path.join(__dirname, '..', '.rcode', '.commit-lock')); } catch { /* ok */ }

  const acq = run(['commit-lock', 'acquire']);
  assert.equal(acq.status, 0, acq.stderr);
  const acqJson = JSON.parse(acq.stdout);
  assert.equal(acqJson.acquired, true);

  const st = run(['commit-lock', 'status']);
  assert.equal(JSON.parse(st.stdout).held, true);

  const rel = run(['commit-lock', 'release']);
  assert.equal(JSON.parse(rel.stdout).ok, true);

  const bad = run(['worktree', 'check-base']);
  assert.notEqual(bad.status, 0);

  const frag = run(['executor', 'prompt-boilerplate', '--mode', 'parallel', '--expected-base', 'deadbeef']);
  assert.equal(frag.status, 0, frag.stderr);
  assert.match(frag.stdout, /worktree check-base --expected deadbeef/);
  assert.doesNotMatch(frag.stdout, /^\s*\{/); // raw text, not JSON
});

test('execute-waves.md no longer embeds the old spinlock bash; it points at rcode-tools', () => {
  const text = fs.readFileSync(WAVES, 'utf8');
  assert.doesNotMatch(text, /LOCK_DIR="\.rcode\/\.commit-lock"/);
  assert.doesNotMatch(text, /while ! mkdir "\$LOCK_DIR"/);
  assert.match(text, /commit-lock acquire/);
  assert.match(text, /worktree check-base/);
  assert.match(text, /executor prompt-boilerplate/);
  assert.match(text, /OPT-07/);
  // Measurable shrink of the Task prompt region vs the historical ~7.7KB trio.
  const start = text.indexOf('prompt="');
  const end = text.indexOf(')\n   ```', start);
  assert.ok(start > 0 && end > start);
  const promptBytes = Buffer.byteLength(text.slice(start, end));
  assert.ok(promptBytes < 5500, `Task prompt region is ${promptBytes} B — expected under 5500 after OPT-07`);
});
