'use strict';
// OPT-11: `verify run <phase-dir>` executes the <verify><automated> command of each plan task so the verifier agent
// reads results instead of re-deriving and re-running them. Plan text is untrusted (LLM-written), so a command runs
// ONLY if it tokenises to plain argv (no pipes, redirects, substitution, chaining) AND its program is on a short
// allow-list of test runners. Everything else is reported `skipped` with the reason, never run through a shell.
const { spawnSync } = require('node:child_process');
const { readPlans } = require('./plan-lint.cjs');
const fs = require('node:fs');

// Test runners only. No package fetchers (npx/dlx), no interpreters that run arbitrary -e from here except node/python
// which plans use for check scripts; a plan that needs more goes through an approved gate (`gate approve`) instead.
const ALLOWED = new Set(['node', 'npm', 'pnpm', 'yarn', 'pytest', 'python', 'python3', 'cargo', 'go', 'make', 'tsc', 'vitest', 'jest']);
// 5 min: long enough for a normal unit suite, short enough that a hung command cannot stall verification.
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
const SHELL_META = /[|&;<>`$(){}*?~!\\\n]/;

function tokenize(cmd) {
  const out = []; let cur = ''; let q = null; let has = false;
  for (const c of cmd) {
    if (q) { if (c === q) q = null; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (/\s/.test(c)) { if (has || cur) { out.push(cur); cur = ''; has = false; } continue; }
    cur += c; has = true;
  }
  if (q) return null;
  if (has || cur) out.push(cur);
  return out;
}

function classify(cmd) {
  if (!cmd) return { run: false, reason: 'no <automated> command' };
  // Meta characters are only rejected OUTSIDE quotes: strip quoted spans first.
  const unquoted = cmd.replace(/"[^"]*"|'[^']*'/g, '');
  if (SHELL_META.test(unquoted)) return { run: false, reason: 'shell syntax (pipe/redirect/substitution/chaining) is never run without an approved gate' };
  const argv = tokenize(cmd);
  if (!argv || !argv.length) return { run: false, reason: 'unparseable command' };
  if (/^[A-Za-z_]\w*=/.test(argv[0])) return { run: false, reason: 'env-prefixed command' };
  if (!ALLOWED.has(argv[0])) return { run: false, reason: `program '${argv[0]}' is not an allow-listed test runner` };
  return { run: true, argv };
}

function teeLogs(phaseDir, results) {
  // OPT-11: full command output lives under phase logs/; the return value keeps a short tail for agents.
  try {
    const logDir = require('node:path').join(phaseDir, 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    const lines = results.map((r) => JSON.stringify({
      plan: r.plan, task: r.task, command: r.command, status: r.status,
      exit: r.exit ?? null, reason: r.reason ?? null, log: r.log ?? r.tail ?? '',
    }));
    fs.writeFileSync(require('node:path').join(logDir, 'verify-run.jsonl'), `${lines.join('\n')}\n`);
  } catch { /* never fail verification because of log IO */ }
}

function runPhase(projectRoot, phaseDir, { timeoutMs = DEFAULT_TIMEOUT_MS, exec = spawnSync } = {}) {
  if (!fs.existsSync(phaseDir)) throw new Error(`phase dir not found: ${phaseDir}`);
  const results = [];
  for (const plan of readPlans(phaseDir)) {
    for (const t of plan.tasks) {
      const c = classify(t.automated);
      if (!c.run) { results.push({ plan: plan.file, task: t.id, command: t.automated, status: 'skipped', reason: c.reason }); continue; }
      const r = exec(c.argv[0], c.argv.slice(1), { cwd: projectRoot, encoding: 'utf8', timeout: timeoutMs, shell: false });
      const timedOut = r.error && r.error.code === 'ETIMEDOUT';
      const log = String((r.stdout || '') + (r.stderr || ''));
      results.push({
        plan: plan.file, task: t.id, command: t.automated,
        status: timedOut ? 'timeout' : r.status === 0 ? 'passed' : 'failed',
        exit: r.status, log, tail: log.slice(-400),
      });
    }
  }
  teeLogs(phaseDir, results);
  const count = (s) => results.filter((x) => x.status === s).length;
  return { ok: count('failed') + count('timeout') === 0, passed: count('passed'), failed: count('failed'), timeout: count('timeout'), skipped: count('skipped'), results };
}

module.exports = { runPhase, classify, tokenize, ALLOWED };
