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

module.exports = { check, canSpawn, DIMENSIONS };
