'use strict';
/**
 * scheduler.cjs — P1-04: one wave algorithm and a ready-queue admission
 * function. Pure and deterministic (same input => same output); it neither
 * spawns nor touches the ledger. A cycle or unknown dependency is a hard error.
 *
 * admit() decides which READY tasks may start NOW under: dependency policy
 * (deps must be `verified`, or `reported` if configured), max_parallel,
 * file-claim overlap (dir/glob containment, conservative), serialized
 * resources (lockfiles, migrations: one holder at a time) and a soft memory
 * cap. The decision never depends on optional budget trimming.
 */

class SchedulerError extends Error {
  constructor(code, message, detail) { super(message); this.code = code; this.detail = detail; }
}

/** Kahn layering. tasks: [{id, depends_on:[]}] -> string[][] (each wave sorted). */
function computeWaves(tasks) {
  const ids = new Set(tasks.map((t) => t.id));
  if (ids.size !== tasks.length) throw new SchedulerError('INVALID_INPUT', 'duplicate task ids');
  const indeg = new Map(); const out = new Map();
  for (const t of tasks) { indeg.set(t.id, 0); out.set(t.id, []); }
  for (const t of tasks) {
    for (const d of t.depends_on || []) {
      if (!ids.has(d)) throw new SchedulerError('INVALID_INPUT', `task ${t.id} depends on unknown task ${d}`);
      if (d === t.id) throw new SchedulerError('CYCLE', `task ${t.id} depends on itself`, { cycle: [t.id] });
      indeg.set(t.id, indeg.get(t.id) + 1); out.get(d).push(t.id);
    }
  }
  const waves = [];
  let layer = [...indeg].filter(([, n]) => n === 0).map(([id]) => id).sort();
  let seen = 0;
  while (layer.length) {
    waves.push(layer); seen += layer.length;
    const next = [];
    for (const id of layer) for (const o of out.get(id)) { indeg.set(o, indeg.get(o) - 1); if (indeg.get(o) === 0) next.push(o); }
    layer = next.sort();
  }
  if (seen !== tasks.length) {
    const cycle = [...indeg].filter(([, n]) => n > 0).map(([id]) => id).sort();
    throw new SchedulerError('CYCLE', `dependency cycle among: ${cycle.join(', ')}`, { cycle });
  }
  return waves;
}

/**
 * Wave assignment for callers holding plan nodes: dependencies that name no node in
 * this set are EXTERNAL (e.g. an earlier phase) and ignored but reported; a cycle
 * throws. Returns 0-based layers: wave 0 = no in-set deps.
 */
function assignWaves(nodes) {
  const ids = new Set(nodes.map((n) => n.id));
  const unknown_deps = [];
  const clean = nodes.map((n) => ({
    id: n.id,
    depends_on: (n.depends_on || []).filter((d) => { if (ids.has(d)) return true; unknown_deps.push({ id: n.id, dep: d }); return false; }),
  }));
  const layers = computeWaves(clean);
  const wave = {};
  layers.forEach((l, i) => l.forEach((id) => { wave[id] = i; }));
  return { wave, layers, unknown_deps };
}

// ---- file claims ---------------------------------------------------------
const norm = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
const hasGlob = (p) => /[*?[]/.test(p);
const staticPrefix = (p) => { const i = p.search(/[*?[]/); return i === -1 ? p : p.slice(0, i); };
function globToRegex(g) {
  let r = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') { if (g[i + 1] === '*') { r += '.*'; i++; if (g[i + 1] === '/') i++; } else r += '[^/]*'; }
    else if (c === '?') r += '[^/]';
    else r += c.replace(/[.+^${}()|\\\]\[]/g, '\\$&');
  }
  return new RegExp(`^${r}$`);
}
/** Do two claims (file, dir or glob) possibly touch the same path? Conservative: true when unsure. */
function claimsOverlap(a, b) {
  const x = norm(a); const y = norm(b);
  if (x === y) return true;
  const gx = hasGlob(x); const gy = hasGlob(y);
  if (!gx && !gy) return x.startsWith(y + '/') || y.startsWith(x + '/');
  if (gx && !gy) {
    if (globToRegex(x).test(y)) return true;                 // y is a file the glob matches
    const prefix = staticPrefix(x);
    if (prefix.startsWith(y + '/') || prefix === y) return true; // y is a directory containing the glob's root
    return prefix === '' && !/\.[A-Za-z0-9]+$/.test(y);        // leading wildcard vs a directory-looking path: unsure => overlap
  }
  if (!gx && gy) return claimsOverlap(y, x);
  const px = staticPrefix(x); const py = staticPrefix(y);
  return px.startsWith(py) || py.startsWith(px);
}
const anyOverlap = (as, bs) => as.some((a) => bs.some((b) => claimsOverlap(a, b)));

/**
 * @param {object} p
 * @param {Array<{id:string,status:string,depends_on?:string[],claims?:string[],resources?:string[],lease_expired?:boolean}>} p.tasks
 * @param {number} [p.max_parallel=3]
 * @param {'verified'|'reported'} [p.dependency_policy='verified']
 * @param {string[]} [p.serialized_resources]  resources of which only one task may run at a time
 * @param {number|null} [p.free_mem_mb]        null = unknown (no throttle claimed)
 * @param {number} [p.low_mem_mb=1500]
 */
function admit({ tasks, max_parallel = 3, dependency_policy = 'verified', serialized_resources = ['lockfile', 'migrations'], free_mem_mb = null, low_mem_mb = 1500 }) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  computeWaves(tasks.map((t) => ({ id: t.id, depends_on: t.depends_on || [] }))); // hard-fails on cycles / unknown deps
  const okDep = (s) => (dependency_policy === 'reported' ? ['verified', 'reported'].includes(s) : s === 'verified');
  const running = tasks.filter((t) => t.status === 'claimed' && !t.lease_expired);
  let cap = Math.max(1, Math.floor(max_parallel));
  const notes = [];
  if (free_mem_mb != null && free_mem_mb < low_mem_mb) { cap = 1; notes.push(`low memory (${free_mem_mb} MB < ${low_mem_mb} MB): concurrency capped at 1`); }
  const waveIndex = new Map();
  computeWaves(tasks.map((t) => ({ id: t.id, depends_on: t.depends_on || [] }))).forEach((w, i) => w.forEach((id) => waveIndex.set(id, i)));

  const heldClaims = running.flatMap((t) => t.claims || []);
  const heldRes = new Set(running.flatMap((t) => t.resources || []));
  const admitted = []; const deferred = [];
  const candidates = tasks
    .filter((t) => t.status === 'ready' || (t.status === 'claimed' && t.lease_expired))
    .sort((a, b) => waveIndex.get(a.id) - waveIndex.get(b.id) || (a.id < b.id ? -1 : 1));
  for (const t of candidates) {
    const blockedBy = (t.depends_on || []).filter((d) => !okDep(byId.get(d).status));
    if (blockedBy.length) { deferred.push({ id: t.id, reason: `waiting on ${blockedBy.join(', ')}` }); continue; }
    if (running.length + admitted.length >= cap) { deferred.push({ id: t.id, reason: `max_parallel ${cap} reached` }); continue; }
    const myClaims = t.claims || [];
    if (anyOverlap(myClaims, heldClaims)) { deferred.push({ id: t.id, reason: 'file claim overlaps a running/admitted task' }); continue; }
    const clash = (t.resources || []).find((r) => serialized_resources.includes(r) && heldRes.has(r));
    if (clash) { deferred.push({ id: t.id, reason: `serialized resource '${clash}' is held` }); continue; }
    admitted.push(t.id);
    heldClaims.push(...myClaims);
    for (const r of t.resources || []) heldRes.add(r);
  }
  return { admit: admitted, deferred, running: running.map((t) => t.id), max_parallel: cap, notes };
}

module.exports = { computeWaves, assignWaves, admit, claimsOverlap, SchedulerError };
