'use strict';
/**
 * budget.cjs — P1-07 core: a run budget is checked against OBSERVED usage.
 * Unknown usage (null) is never treated as zero and never as exceeded: it is
 * reported as `unknown`, because pretending to enforce a token ceiling with no
 * measurement would be fake safety. Spawn and wall-clock ceilings need no
 * provider data and are always enforceable. Pure; stdlib only.
 */
const DIMENSIONS = ['spawns', 'tool_calls', 'wall_ms', 'tokens'];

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

/**
 * Derive observed usage from a ledger fold. Wall-clock comes from run.started_at
 * (no provider). Tokens/tool_calls stay null until OPT-06 supplies a source —
 * unknown must never be coerced to zero.
 */
function observeUsage(runFold, { now = Date.now() } = {}) {
  const started = runFold?.run?.started_at ? Date.parse(runFold.run.started_at) : NaN;
  const wall_ms = Number.isFinite(started) ? Math.max(0, now - started) : null;
  const tasks = runFold?.tasks ? Object.values(runFold.tasks) : [];
  const spawns = tasks.reduce((n, t) => n + (Number(t.attempts) || 0), 0);
  return { spawns, wall_ms, tool_calls: null, tokens: null };
}

module.exports = { check, canSpawn, observeUsage, DIMENSIONS };
