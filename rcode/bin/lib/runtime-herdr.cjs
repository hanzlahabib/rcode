'use strict';
/**
 * runtime-herdr.cjs — P3-03: optional Herdr adapter over the structured
 * `herdr agent prompt/wait` interface (NOT send-keys, NOT screen scraping).
 *
 * Contract: the worker is told (short fixed prompt) to read an envelope FILE and
 * write a result FILE. Success is never inferred from terminal output or from
 * the pane reaching `done`/`idle`: only a result file that passes
 * validateResult counts, and even then it is only `reported`. A missing or
 * invalid result file, a `blocked` agent, or a timeout all fail closed.
 * The adapter never starts an agent: the caller names an existing target.
 * `exec` is injectable so the contract is testable without a live Herdr.
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { validateResult } = require('./runtime-contract.cjs');

const REQUIRED_SUBCOMMANDS = ['prompt', 'wait', 'get'];
const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000;

function defaultExec(argv, { timeoutMs }) {
  return new Promise((resolve, reject) => {
    execFile('herdr', argv, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { const e = new Error(`herdr ${argv.slice(0, 2).join(' ')} failed: ${(stderr || err.message).toString().slice(0, 200)}`); e.code = err.code; return reject(e); }
      resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

function createHerdrAdapter({ root, target, exec = defaultExec, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!root || !target) throw new Error('herdr adapter needs { root, target }: it does not start agents');
  const safeTarget = String(target);
  if (!/^[\w.:@/-]{1,80}$/.test(safeTarget)) throw new Error('herdr target contains unsupported characters');

  return {
    name: 'herdr',
    /** Probe the installed CLI instead of assuming it. */
    async capabilities() {
      try {
        const { stdout } = await exec(['agent', '--help'], { timeoutMs: 10000 });
        const missing = REQUIRED_SUBCOMMANDS.filter((s) => !new RegExp(`^\\s+${s}\\s`, 'm').test(stdout));
        return { available: missing.length === 0, missing, structured_result: true, spawns_processes: false, uses_send_keys: false };
      } catch (e) { return { available: false, error: String(e.message).slice(0, 120), structured_result: false }; }
    },
    async dispatch(envelope) {
      const runDir = path.join(root, '.rcode', 'runs', envelope.run_id);
      const envDir = path.join(runDir, 'envelopes'); const resDir = path.join(runDir, 'results');
      fs.mkdirSync(envDir, { recursive: true }); fs.mkdirSync(resDir, { recursive: true });
      const stem = `${envelope.task_id.replace(/[^\w.-]/g, '_')}.${envelope.attempt}`;
      const envPath = path.join(envDir, `${stem}.json`); const resPath = path.join(resDir, `${stem}.json`);
      fs.writeFileSync(envPath, JSON.stringify(envelope, null, 2));
      try { fs.unlinkSync(resPath); } catch { /* none yet */ }
      // Fixed template + two paths only: nothing from the task text reaches argv or the prompt.
      const prompt = `rcode task ${envelope.task_id} attempt ${envelope.attempt}. Read ${path.relative(root, envPath)} for the objective, claims and rules. `
        + `When finished write JSON {"task_id","status":"reported"|"failed"|"blocked","commit_sha","summary","files_changed"} to ${path.relative(root, resPath)}. `
        + 'Do not mark anything verified or complete.';
      await exec(['agent', 'prompt', safeTarget, prompt, '--wait', '--until', 'idle', '--until', 'done', '--until', 'blocked'], { timeoutMs });
      const { stdout } = await exec(['agent', 'get', safeTarget], { timeoutMs: 15000 });
      // Structured field only (real shape: {"result":{"agent":{"agent_status":"blocked",...}}}). A word match over the
      // whole output would be fooled by a pane TITLE such as "unblocked login flow".
      let agentStatus = null;
      try { const j = JSON.parse(stdout); agentStatus = (j.result && j.result.agent && j.result.agent.agent_status) || null; } catch { agentStatus = null; }
      if (agentStatus === 'blocked' && !fs.existsSync(resPath)) return { task_id: envelope.task_id, status: 'blocked', summary: 'agent reported blocked and wrote no result' };
      let result;
      try { result = JSON.parse(fs.readFileSync(resPath, 'utf8')); } catch {
        return { task_id: envelope.task_id, status: 'failed', summary: 'no valid result file was written; terminal state is not evidence of success' };
      }
      const v = validateResult(result, envelope);
      if (!v.ok) return { task_id: envelope.task_id, status: 'failed', summary: `invalid result file: ${v.errors.join('; ').slice(0, 300)}` };
      return result;
    },
  };
}

module.exports = { createHerdrAdapter, REQUIRED_SUBCOMMANDS };
