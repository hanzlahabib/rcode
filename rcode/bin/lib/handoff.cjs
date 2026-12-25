'use strict';
/**
 * handoff.cjs — P0-03: one canonical HANDOFF location + stale rejection.
 *
 * Writers: /rcode-pause-work -> .rcode/HANDOFF.json (rich), pre-compact hook ->
 * .rcode/HANDOFF.precompact.json (distinct file, never clobbers pause-work).
 * Legacy: .planning/HANDOFF.json is still read for one release.
 * Every handoff is stamped with project, branch and head_sha; a reader
 * rejects mismatches instead of resuming into the wrong context.
 * Stdlib only; ships to consumer projects.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const CANDIDATES = [
  { rel: path.join('.rcode', 'HANDOFF.json'), kind: 'pause-work' },
  { rel: path.join('.rcode', 'HANDOFF.precompact.json'), kind: 'pre-compact' },
  { rel: path.join('.planning', 'HANDOFF.json'), kind: 'legacy' },
];

function git(cwd, args) {
  try { return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; }
}

function identity(cwd) {
  let project = null;
  try { project = JSON.parse(fs.readFileSync(path.join(cwd, '.rcode', 'state.json'), 'utf8')).project ?? null; } catch { /* none */ }
  return {
    project,
    branch: git(cwd, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
    head_sha: git(cwd, ['rev-parse', 'HEAD']),
  };
}

/** Add project/branch/head_sha stamps (never overwrites caller-provided ones). */
function stamp(obj, cwd) {
  const id = identity(cwd);
  return { ...obj, project: obj.project ?? id.project, branch: obj.branch ?? id.branch, head_sha: obj.head_sha ?? id.head_sha };
}

/**
 * Locate and validate the handoff. Original files are never modified/deleted here.
 * @returns {{found:boolean, path?:string, kind?:string, handoff?:object, stale:string[], warnings:string[], candidates:string[]}}
 */
function resolve(cwd) {
  const out = { found: false, stale: [], warnings: [], candidates: [] };
  const id = identity(cwd);
  for (const c of CANDIDATES) {
    const file = path.join(cwd, c.rel);
    if (!fs.existsSync(file)) continue;
    out.candidates.push(c.rel);
    if (out.found) continue; // first (highest-priority) valid candidate wins
    let handoff;
    try { handoff = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
      out.warnings.push(`${c.rel} is unreadable/truncated (${e.message.slice(0, 60)}); trying next source`);
      continue;
    }
    out.found = true;
    out.path = c.rel;
    out.kind = c.kind;
    out.handoff = handoff;
    if (c.kind === 'legacy') out.warnings.push(`${c.rel} is a legacy location; re-run /rcode-pause-work to write .rcode/HANDOFF.json`);
    if (handoff.project && id.project && handoff.project !== id.project) out.stale.push(`project mismatch: handoff=${handoff.project} current=${id.project}`);
    if (handoff.branch && id.branch && handoff.branch !== id.branch) out.stale.push(`branch mismatch: handoff=${handoff.branch} current=${id.branch}`);
    if (handoff.head_sha && id.head_sha && handoff.head_sha !== id.head_sha) {
      out.warnings.push(`HEAD moved since handoff (${handoff.head_sha.slice(0, 8)} -> ${id.head_sha.slice(0, 8)}); inspect git log before resuming`);
    }
    if (!handoff.branch && !handoff.head_sha) out.warnings.push('handoff carries no branch/head_sha stamp; staleness cannot be checked');
  }
  out.stale_rejected = out.stale.length > 0;
  return out;
}

function dispatch(args, cwd) {
  const sub = args[0] || 'resolve';
  if (sub === 'resolve') return { ok: true, ...resolve(cwd) };
  if (sub === 'stamp') {
    const file = path.join(cwd, '.rcode', 'HANDOFF.json');
    const cur = JSON.parse(fs.readFileSync(file, 'utf8'));
    const next = stamp(cur, cwd);
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
    fs.renameSync(tmp, file);
    return { ok: true, stamped: { project: next.project, branch: next.branch, head_sha: next.head_sha } };
  }
  throw new Error(`Unknown handoff subcommand: ${sub}. Valid: resolve | stamp`);
}

module.exports = { resolve, stamp, identity, dispatch };
