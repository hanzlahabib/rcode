'use strict';
/**
 * budget.cjs — P1-07 / OPT-13: a run budget is checked against OBSERVED usage.
 * Unknown usage (null) is never treated as zero and never as exceeded: it is
 * reported as `unknown`, because pretending to enforce a token ceiling with no
 * measurement would be fake safety. Spawn and wall-clock ceilings need no
 * provider data and are always enforceable. The task-gate hook calls
 * `enforceAtGate` so wall-clock (and tokens when measured) share the same
 * PreToolUse path as the dispatch spawn cap. Stdlib only.
 */
const fs = require('fs');
const path = require('path');

const DIMENSIONS = ['spawns', 'tool_calls', 'wall_ms', 'tokens'];
/** Default wall-clock ceilings by dispatch level (ms). null = no limit. */
const DEFAULT_WALL_MS = { L0: null, L1: 15 * 60 * 1000, L2: 45 * 60 * 1000, L3: 120 * 60 * 1000 };

/** @returns {{ok:boolean, exceeded:Array<{dimension:string,limit:number,used:number}>, unknown:string[], remaining:Object<string,number|null>}} */
function check(budget, usage) {
  const exceeded = []; const unknown = []; const remaining = {};
  for (const d of DIMENSIONS) {
    const limit = budget && Number.isFinite(budget[`max_${d}`]) ? budget[`max_${d}`] : null;
    const used = usage && Number.isFinite(usage[d]) && usage[d] >= 0 ? usage[d] : null;
    if (limit == null) { remaining[d] = null; continue; }
    if (used == null) { unknown.push(d); remaining[d] = null; continue; }
    remaining[d] = Math.max(0, limit - used);
    if (used > limit) exceeded.push({ dimension: d, limit, used });
  }
  return { ok: exceeded.length === 0, exceeded, unknown, remaining };
}

/** Would starting `n` more spawns stay within budget? (spawn ceiling is always enforceable) */
function canSpawn(budget, usage, n = 1) {
  const limit = budget && Number.isFinite(budget.max_spawns) ? budget.max_spawns : null;
  if (limit == null) return { allowed: true };
  const used = usage && Number.isFinite(usage.spawns) ? usage.spawns : 0;
  return used + n <= limit ? { allowed: true } : { allowed: false, reason: `spawn ceiling ${limit} would be exceeded (${used}+${n})` };
}

function telemetryPath(root, runId) {
  return path.join(root, '.rcode', 'telemetry', `run-${runId}.json`);
}

/** Sum measured tokens from cost-track output; null when the file is missing/empty (unknown, not zero). */
function readCostTokens(root) {
  try {
    const text = fs.readFileSync(path.join(root, '.rcode', 'telemetry', 'cost.jsonl'), 'utf8');
    let total = 0; let any = false;
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      const n = Number(row.total_tokens ?? ((row.input_tokens || 0) + (row.output_tokens || 0)));
      if (Number.isFinite(n) && n >= 0) { total += n; any = true; }
    }
    return any ? total : null;
  } catch { return null; }
}

/**
 * Build observed usage + limits for an active dispatch, persist the counter, and
 * return budget.check(). Spawn caps stay on admitSpawn; this gate covers wall_ms
 * (always) and tokens (only when cost.jsonl has measurements).
 */
function enforceAtGate(root, dispatch, { now = Date.now() } = {}) {
  if (!dispatch || !dispatch.id) return { ok: true, exceeded: [], unknown: [], remaining: {}, skipped: 'no dispatch' };
  const custom = dispatch.decision && dispatch.decision.budget;
  const budget = {
    max_spawns: null, // admitSpawn owns the spawn ceiling + agent allow-list
    max_tool_calls: custom && Number.isFinite(custom.max_tool_calls) ? custom.max_tool_calls : null,
    max_wall_ms: custom && Number.isFinite(custom.max_wall_ms) ? custom.max_wall_ms : (DEFAULT_WALL_MS[dispatch.level] ?? null),
    max_tokens: custom && Number.isFinite(custom.max_tokens) ? custom.max_tokens : null,
  };
  const started = Date.parse(dispatch.created_at);
  const usage = {
    spawns: Number.isFinite(dispatch.spawn_count) ? dispatch.spawn_count : 0,
    tool_calls: null,
    wall_ms: Number.isFinite(started) ? Math.max(0, now - started) : null,
    tokens: readCostTokens(root),
  };
  const result = check(budget, usage);
  try {
    const file = telemetryPath(root, dispatch.id);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({
      schema_version: 1, run_id: dispatch.id, level: dispatch.level,
      checked_at: new Date(now).toISOString(), budget, usage,
      ok: result.ok, exceeded: result.exceeded, unknown: result.unknown,
    }, null, 2)}\n`);
  } catch { /* counter persistence must never brick the host */ }
  return result;
}

module.exports = { check, canSpawn, DIMENSIONS, DEFAULT_WALL_MS, enforceAtGate, readCostTokens, telemetryPath };
