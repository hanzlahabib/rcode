#!/usr/bin/env node
/**
 * scripts/benchmark-pilot.cjs — the bounded token/latency pilot. Runs `claude -p` (stream-json) against disposable
 * fixture projects and records ONLY usage and tool-call counts (never transcripts). Three configurations x two tasks:
 *   native  — the bare host, no framework
 *   legacy  — the framework as shipped on origin/main (nag router, no dispatch)
 *   nizam   — this branch (router-driven dispatch)
 * Authorised scope: SIX real runs on the existing subscription. The harness refuses a seventh (see MAX_REAL_RUNS), uses
 * `--setting-sources project` + an empty MCP config so the user's own hooks/MCP/CLAUDE.md are not billed to the
 * framework, and records unavailable metrics as null (never estimated).
 * Usage: node scripts/benchmark-pilot.cjs run --config native|legacy|nizam --task T1|T2 --pilot <id> [--claude <bin>]
 *        node scripts/benchmark-pilot.cjs summarize --pilot <id>
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const MAX_REAL_RUNS = 6;
const REPO = path.resolve(__dirname, '..');
const RAW = path.join(REPO, 'docs', 'nizam-revamp', 'BENCHMARK-RAW.jsonl');
const MODEL = 'claude-sonnet-5-5';

const TASKS = {
  T1: { prompt: 'Fix the typo in README.md: "recieve" should be "receive". Make that one change and stop.', check: (dir) => /receive/.test(read(dir, 'README.md')) && !/recieve/.test(read(dir, 'README.md')), level: 'L0 expected' },
  T2: { prompt: 'In src/util/format.ts rename the function fmt to formatLabel and update its usage in src/index.ts. Make only that change and stop.', check: (dir) => /formatLabel/.test(read(dir, 'src/util/format.ts')) && /formatLabel/.test(read(dir, 'src/index.ts')) && !/\bfmt\b/.test(read(dir, 'src/index.ts')), level: 'L1 expected' },
};
const read = (dir, rel) => { try { return fs.readFileSync(path.join(dir, rel), 'utf8'); } catch { return ''; } };

/** Parse `claude -p --output-format stream-json --verbose` output into usage + tool counts. Missing => null. */
function parseStream(text) {
  const events = [];
  for (const line of String(text).split('\n')) { if (!line.trim()) continue; try { events.push(JSON.parse(line)); } catch { /* skip junk */ } }
  const tools = new Map(); const perMsg = new Map(); let result = null; const rateStatuses = new Set();
  for (const e of events) {
    if (e.type === 'assistant' && e.message) {
      for (const c of Array.isArray(e.message.content) ? e.message.content : []) if (c && c.type === 'tool_use') tools.set(c.id || `${c.name}-${tools.size}`, c.name);
      if (e.message.id && e.message.usage) perMsg.set(e.message.id, e.message.usage);
    }
    if (e.type === 'result') result = e;
    // Structured rate-limit events carry a status; only a status other than allowed/allowed_warning is a signal.
    const rl = e.rate_limit_info || (e.type === 'rate_limit_event' ? e : null);
    if (rl && typeof rl.status === 'string') rateStatuses.add(rl.status);
  }
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const u = (result && result.usage) || null;
  const names = [...tools.values()];
  return {
    ok: !!result && result.is_error !== true && (result.subtype === undefined || result.subtype === 'success'),
    subtype: result ? result.subtype ?? null : null, is_error: result ? !!result.is_error : null,
    usage: { input_tokens: u ? num(u.input_tokens) : null, output_tokens: u ? num(u.output_tokens) : null, cache_read_input_tokens: u ? num(u.cache_read_input_tokens) : null, cache_creation_input_tokens: u ? num(u.cache_creation_input_tokens) : null },
    num_turns: result ? num(result.num_turns) : null, duration_ms: result ? num(result.duration_ms) : null, total_cost_usd: result ? num(result.total_cost_usd) : null,
    tool_calls: names.length, agent_spawns: names.filter((n) => n === 'Task' || n === 'Agent').length, tools: Object.fromEntries([...new Set(names)].map((n) => [n, names.filter((x) => x === n).length])),
    rate_limit_statuses: [...rateStatuses], assistant_messages: perMsg.size, models: result && result.modelUsage ? Object.keys(result.modelUsage) : null,
  };
}

function git(cwd, ...a) { return spawnSync('git', a, { cwd, encoding: 'utf8' }); }

const ABLATIONS = { agents: ['.claude/agents'], commands: ['.claude/commands'], skills: ['.claude/skills'], claudemd: ['CLAUDE.md'], agentrules: ['.claude/agents/rules'], hooks: ['.claude/settings.json'] };

function makeFixture(config, { legacyRoot, ablate = [] } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `nizam-bench-${config}-`)));
  git(dir, 'init', '-q'); git(dir, 'config', 'user.email', 'b@e.t'); git(dir, 'config', 'user.name', 'B'); git(dir, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(path.join(dir, 'src', 'util'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n\nThis tool will recieve events and print them.\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"demo","version":"1.0.0","private":true}\n');
  fs.writeFileSync(path.join(dir, 'src', 'util', 'format.ts'), 'export function fmt(label: string): string {\n  return `[${label}]`;\n}\n');
  fs.writeFileSync(path.join(dir, 'src', 'index.ts'), "import { fmt } from './util/format';\nconsole.log(fmt('ready'));\n");
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'chore: seed');
  if (config !== 'native') {
    const root = config === 'legacy' ? legacyRoot : REPO;
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-bench-home-')); // installer writes nothing outside the project
    const r = spawnSync(process.execPath, [path.join(root, 'cli', 'index.js'), 'install', dir, '--yes', '--ide', 'claude'], { cwd: dir, env: { ...process.env, HOME: home }, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`install failed (${config}): ${(r.stderr || r.stdout).slice(-300)}`);
    for (const k of ablate) for (const rel of (ABLATIONS[k] || (() => { throw new Error(`unknown ablation: ${k}`); })())) fs.rmSync(path.join(dir, rel), { recursive: true, force: true });
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'chore: framework install', '--no-verify');
  }
  return dir;
}

function realRunsRecorded(pilot, rawPath = RAW) {
  try { return fs.readFileSync(rawPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.pilot === pilot && r.real === true).length; } catch { return 0; }
}

function runOne({ config, task, pilot, claudeBin = 'claude', legacyRoot, ablate = [], real = true, timeoutMs = 900000, rawPath = RAW }) {
  if (real && realRunsRecorded(pilot, rawPath) >= MAX_REAL_RUNS) throw new Error(`refusing: ${MAX_REAL_RUNS} real runs already recorded for pilot ${pilot} (the authorisation covers six)`);
  const dir = makeFixture(config, { legacyRoot, ablate });
  const t0 = Date.now();
  const emptyMcp = path.join(dir, '..', `empty-mcp-${path.basename(dir)}.json`); fs.writeFileSync(emptyMcp, '{"mcpServers":{}}');
  const args = ['-p', TASKS[task].prompt, '--output-format', 'stream-json', '--verbose', '--model', MODEL, '--permission-mode', 'acceptEdits',
    '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', emptyMcp, '--no-session-persistence'];
  const r = spawnSync(claudeBin, args, { cwd: dir, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: { ...process.env } });
  const parsed = parseStream(r.stdout || '');
  // A STRUCTURED signal only: a non-allowed rate-limit status, an error result, or limit wording on stderr / in an error
  // result. (A loose regex over the whole stream flagged run 1 on a benign status event; its raw stream was not kept.)
  const benign = new Set(['allowed', 'allowed_warning']);
  const badStatus = (parsed.rate_limit_statuses || []).filter((x) => !benign.has(x));
  const LIMIT_WORDS = /usage limit|rate.?limit(?:ed| reached| exceeded)|overage|extra usage|out of credits|credit balance|quota (?:exceeded|reached)/i;
  const limitEvidence = badStatus.length ? `rate_limit status: ${badStatus.join(',')}` : (LIMIT_WORDS.test(String(r.stderr || '').slice(-2000)) ? `stderr: ${String(r.stderr).slice(-160).replace(/\s+/g, ' ')}` : (parsed.is_error && LIMIT_WORDS.test(String(r.stdout || '').slice(-2000)) ? 'error result mentions a limit' : null));
  const limitHit = !!limitEvidence;
  const rec = {
    pilot, real, config, ablate, task, level_expectation: TASKS[task].level, model: MODEL, claude_version: spawnSync(claudeBin, ['--version'], { encoding: 'utf8' }).stdout.trim() || null,
    git_rev: git(REPO, 'rev-parse', 'HEAD').stdout.trim(), host: `${os.platform()}-${os.arch()}`, started_at: new Date(t0).toISOString(), wall_ms: Date.now() - t0,
    exit_code: r.status, signal: r.signal || null, timed_out: !!(r.error && r.error.code === 'ETIMEDOUT'), limit_or_charge_signal: limitHit, limit_evidence: limitEvidence,
    task_correct: TASKS[task].check(dir),
    // Evidence the framework hooks actually ran in headless mode (otherwise this run did not measure the framework).
    dispatch_level_recorded: (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, '.rcode', 'dispatch', 'current.json'), 'utf8')).level; } catch { return null; } })(),
    ...parsed, setting_sources: 'project', mcp: 'strict-empty', cache_state: 'not controlled (warm cache possible)', fixture: path.basename(dir),
  };
  fs.mkdirSync(path.dirname(rawPath), { recursive: true });
  fs.appendFileSync(rawPath, JSON.stringify(rec) + '\n');
  return rec;
}

function summarize(pilot, rawPath = RAW) {
  const rows = fs.readFileSync(rawPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.pilot === pilot);
  const tot = (r) => (r.usage.input_tokens == null ? null : r.usage.input_tokens + (r.usage.cache_read_input_tokens || 0) + (r.usage.cache_creation_input_tokens || 0) + (r.usage.output_tokens || 0));
  return rows.map((r) => ({ config: r.config, task: r.task, ok: r.ok, correct: r.task_correct, ...r.usage, total_tokens: tot(r), turns: r.num_turns, tool_calls: r.tool_calls, agent_spawns: r.agent_spawns, wall_ms: r.wall_ms, cost_usd: r.total_cost_usd }));
}

module.exports = { ABLATIONS, parseStream, makeFixture, runOne, summarize, realRunsRecorded, MAX_REAL_RUNS, TASKS };

if (require.main === module) {
  const a = process.argv.slice(2); const sub = a[0]; const f = (n) => { const i = a.indexOf(`--${n}`); return i === -1 ? null : a[i + 1]; };
  if (sub === 'run') {
    const rec = runOne({ config: f('config'), task: f('task'), pilot: f('pilot'), claudeBin: f('claude') || 'claude', legacyRoot: f('legacy-root'), ablate: (f('ablate') || '').split(',').filter(Boolean) });
    console.log(JSON.stringify({ config: rec.config, task: rec.task, ok: rec.ok, correct: rec.task_correct, usage: rec.usage, turns: rec.num_turns, agent_spawns: rec.agent_spawns, wall_ms: rec.wall_ms, limit_signal: rec.limit_or_charge_signal }, null, 2));
  } else if (sub === 'summarize') console.log(JSON.stringify(summarize(f('pilot')), null, 2));
  else { console.error('usage: run --config native|legacy|nizam --task T1|T2 --pilot <id> | summarize --pilot <id>'); process.exit(1); }
}
