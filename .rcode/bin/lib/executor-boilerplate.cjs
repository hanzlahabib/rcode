'use strict';
/**
 * OPT-07 — Executor Task boilerplate as rcode-tools subcommands.
 *
 * The parallel-executor Task prompt used to embed ~7.7KB of spinlock bash,
 * worktree-base repair, and done-field protocol on every spawn. That text now
 * lives here as callable commands; execute-waves.md embeds a short fragment
 * that tells the agent to invoke them instead.
 *
 * Stdlib only. No network. Ships to consumer projects via install.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const LOCK_REL = path.join('.rcode', '.commit-lock');
const DEFAULT_MAX_WAIT_S = 60;
const DEFAULT_STALE_S = 300;

function lockDir(projectRoot) {
  return path.join(projectRoot, LOCK_REL);
}

function sleepSync(ms, sleepFn) {
  if (typeof sleepFn === 'function') {
    sleepFn(ms);
    return;
  }
  // Atomics.wait is the portable sync sleep (no shell, no child process).
  const buf = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(buf, 0, 0, Math.max(0, ms));
}

function mtimeMs(dir) {
  try {
    return fs.statSync(dir).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * Acquire the commit spinlock (mkdir-based). Breaks stale locks older than staleS.
 * @returns {{ ok: true, acquired: true, waited_s: number, broke_stale?: boolean } | { ok: false, error: string, waited_s: number }}
 */
function acquire(projectRoot, {
  maxWaitS = DEFAULT_MAX_WAIT_S,
  staleS = DEFAULT_STALE_S,
  now = Date.now,
  sleepFn,
} = {}) {
  const dir = lockDir(projectRoot);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const start = now();
  let brokeStale = false;
  // Cap iterations so a broken clock cannot spin forever in tests.
  const maxIter = Math.max(1, Math.ceil(maxWaitS * 2) + 5);
  for (let i = 0; i < maxIter; i++) {
    try {
      fs.mkdirSync(dir);
      const waited = Math.max(0, Math.round((now() - start) / 1000));
      return { ok: true, acquired: true, waited_s: waited, ...(brokeStale ? { broke_stale: true } : {}) };
    } catch (e) {
      if (!e || e.code !== 'EEXIST') {
        return { ok: false, error: String(e && e.message ? e.message : e), waited_s: Math.round((now() - start) / 1000) };
      }
    }
    const ageS = Math.round((now() - mtimeMs(dir)) / 1000);
    if (ageS > staleS) {
      try {
        fs.rmdirSync(dir);
        brokeStale = true;
        continue;
      } catch {
        // Holder may have released between stat and rmdir — retry acquire.
      }
    }
    const waited = (now() - start) / 1000;
    if (waited >= maxWaitS) {
      return {
        ok: false,
        error: `Failed to acquire commit lock within ${maxWaitS}s`,
        waited_s: Math.round(waited),
        lock: LOCK_REL,
      };
    }
    sleepSync(500, sleepFn);
  }
  return { ok: false, error: `Failed to acquire commit lock within ${maxWaitS}s`, waited_s: maxWaitS, lock: LOCK_REL };
}

/** Release the commit lock. Idempotent — missing lock is ok. */
function release(projectRoot) {
  const dir = lockDir(projectRoot);
  try {
    fs.rmdirSync(dir);
    return { ok: true, released: true, lock: LOCK_REL };
  } catch (e) {
    if (e && e.code === 'ENOENT') return { ok: true, released: false, lock: LOCK_REL, note: 'lock was not held' };
    return { ok: false, error: String(e && e.message ? e.message : e), lock: LOCK_REL };
  }
}

/** Status of the commit lock (held or free, age if held). */
function status(projectRoot, { now = Date.now } = {}) {
  const dir = lockDir(projectRoot);
  if (!fs.existsSync(dir)) return { ok: true, held: false, lock: LOCK_REL };
  const ageS = Math.round((now() - mtimeMs(dir)) / 1000);
  return { ok: true, held: true, age_s: ageS, stale: ageS > DEFAULT_STALE_S, lock: LOCK_REL };
}

function git(args, cwd, exec = execFileSync) {
  return exec('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/**
 * Worktree base check (#Windows EnterWorktree bug). If merge-base(HEAD, expected)
 * is not expected, soft-reset onto expected so the executor starts from the
 * feature-branch tip the orchestrator captured.
 */
function checkWorktreeBase(projectRoot, expectedBase, { exec = execFileSync } = {}) {
  if (!expectedBase || !/^[0-9a-f]{7,40}$/i.test(String(expectedBase))) {
    return { ok: false, error: 'expected base SHA required (--expected <sha>)' };
  }
  let head;
  let actualBase;
  try {
    head = git(['rev-parse', 'HEAD'], projectRoot, exec);
    actualBase = git(['merge-base', 'HEAD', expectedBase], projectRoot, exec);
  } catch (e) {
    return { ok: false, error: `git failed: ${e && e.message ? e.message : e}` };
  }
  if (actualBase === expectedBase) {
    return {
      ok: true,
      correct: true,
      corrected: false,
      head,
      actual_base: actualBase,
      expected_base: expectedBase,
    };
  }
  try {
    git(['reset', '--soft', expectedBase], projectRoot, exec);
  } catch (e) {
    return {
      ok: false,
      correct: false,
      corrected: false,
      head,
      actual_base: actualBase,
      expected_base: expectedBase,
      error: `reset --soft failed: ${e && e.message ? e.message : e}`,
    };
  }
  let newHead;
  try {
    newHead = git(['rev-parse', 'HEAD'], projectRoot, exec);
  } catch {
    newHead = expectedBase;
  }
  return {
    ok: true,
    correct: false,
    corrected: true,
    head: newHead,
    actual_base: actualBase,
    expected_base: expectedBase,
    note: 'worktree branch was not based on expected tip; soft-reset applied',
  };
}

/**
 * Short Task-prompt fragment. Orchestrator embeds this (or tells the agent to
 * regenerate via `executor prompt-boilerplate`) instead of the old ~7.7KB inline block.
 */
function promptBoilerplate({ mode = 'parallel', expectedBase = '{EXPECTED_BASE}' } = {}) {
  const parallel = String(mode).toLowerCase() !== 'sequential';
  const lines = [];
  lines.push('<executor_boilerplate>');
  lines.push('FIRST ACTION before any other work — worktree base check:');
  lines.push('```bash');
  lines.push(`node ".rcode/bin/rcode-tools.cjs" worktree check-base --expected ${expectedBase}`);
  lines.push('```');
  lines.push('Obey the JSON: if `corrected` is true the base was repaired; if `ok` is false, STOP and report.');
  lines.push('');
  if (parallel) {
    lines.push('PARALLEL COMMITS — acquire the commit lock around every `git commit` (hooks run normally; never `--no-verify`):');
    lines.push('```bash');
    lines.push('node ".rcode/bin/rcode-tools.cjs" commit-lock acquire   # exit 0 required; aborts after 60s');
    lines.push('git commit -m "..."');
    lines.push('node ".rcode/bin/rcode-tools.cjs" commit-lock release');
    lines.push('```');
    lines.push('Always release on failure too. Do not invent a local spinlock — the tool owns stale-lock recovery.');
  } else {
    lines.push('SEQUENTIAL mode — normal git commits with hooks. Do NOT use `--no-verify`. No commit-lock needed.');
  }
  lines.push('');
  lines.push('<done_field_protocol>');
  lines.push('For every task with a `<done>` field: treat it as the acceptance criterion. Before committing,');
  lines.push('verify every condition (grep, file reads, or CLI). If any fails, fix before committing. Never skip.');
  lines.push('</done_field_protocol>');
  lines.push('</executor_boilerplate>');
  return lines.join('\n');
}

/** CLI dispatcher used by rcode-tools top-level cases. */
function dispatch(projectRoot, family, args) {
  const argv = Array.isArray(args) ? args.slice() : [];
  if (family === 'commit-lock') {
    const sub = argv[0] || 'status';
    if (sub === 'acquire') {
      const r = acquire(projectRoot);
      if (!r.ok) {
        const err = new Error(r.error);
        err.result = r;
        err.exitCode = 1;
        throw err;
      }
      return r;
    }
    if (sub === 'release') return release(projectRoot);
    if (sub === 'status') return status(projectRoot);
    throw new Error('usage: commit-lock acquire|release|status');
  }
  if (family === 'worktree') {
    const sub = argv[0];
    if (sub === 'check-base') {
      const i = argv.indexOf('--expected');
      const expected = i === -1 ? null : argv[i + 1];
      const r = checkWorktreeBase(projectRoot, expected);
      if (!r.ok) {
        const err = new Error(r.error);
        err.result = r;
        err.exitCode = 1;
        throw err;
      }
      return r;
    }
    throw new Error('usage: worktree check-base --expected <sha>');
  }
  if (family === 'executor') {
    const sub = argv[0];
    if (sub === 'prompt-boilerplate') {
      let mode = 'parallel';
      let expectedBase = '{EXPECTED_BASE}';
      for (let i = 1; i < argv.length; i++) {
        if (argv[i] === '--mode' && argv[i + 1]) { mode = argv[++i]; continue; }
        if (argv[i] === '--expected-base' && argv[i + 1]) { expectedBase = argv[++i]; continue; }
      }
      // Raw text for embedding in Task prompts — not JSON-wrapped.
      return { __raw: promptBoilerplate({ mode, expectedBase }) };
    }
    throw new Error('usage: executor prompt-boilerplate [--mode parallel|sequential] [--expected-base <sha>]');
  }
  throw new Error(`unknown executor-boilerplate family: ${family}`);
}

module.exports = {
  acquire,
  release,
  status,
  checkWorktreeBase,
  promptBoilerplate,
  dispatch,
  LOCK_REL,
  DEFAULT_MAX_WAIT_S,
  DEFAULT_STALE_S,
};
