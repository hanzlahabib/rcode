'use strict';
/**
 * state-check.cjs — P1-08 (read-only): derive each phase's status from its
 * ARTIFACTS and report where state.json disagrees. This is the projection
 * contract: status is derived from plans/summaries/verification, not typed.
 * It never writes. Legacy states that predate the completion guard may show
 * `complete` without a passing VERIFICATION; they are reported as
 * `legacy_unverified` (evidence unknown), not rewritten.
 *
 *   derived status: no summaries -> planned; some -> executing; all -> executed;
 *                   all + VERIFICATION passed + falsification -> complete
 */
const fs = require('fs');
const path = require('path');
const { frontmatter } = require('./completion-guard.cjs');

const CANONICAL = new Set(['planned', 'executing', 'executed', 'complete', 'blocked']);
const ALIASES = { completed: 'complete', in_progress: 'executing', 'in-progress': 'executing', active: 'executing', done: 'complete' };
const FALSIFICATION_OK = new Set(['upheld', 'human-accepted']);

function phaseDirs(planningDir, number) {
  const root = path.join(planningDir, 'phases');
  const want = String(number).replace(/^0+(?=\d)/, '');
  try {
    return fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && String(e.name.match(/^(\d+(?:\.\d+)?)/)?.[1] ?? '').replace(/^0+(?=\d)/, '') === want).map((e) => path.join(root, e.name));
  } catch { return []; }
}

function deriveFromArtifacts(planningDir, number) {
  const dirs = phaseDirs(planningDir, number);
  if (dirs.length === 0) return { found: false };
  let plans = 0; let summaries = 0; let verified = false;
  for (const d of dirs) {
    for (const f of fs.readdirSync(d)) {
      if (/-(?:SPRINT|PLAN)\.md$/i.test(f)) plans++;
      else if (/-SUMMARY\.md$/i.test(f)) summaries++;
      else if (/VERIFICATION\.md$/i.test(f)) {
        const fm = frontmatter(fs.readFileSync(path.join(d, f), 'utf8'));
        if (fm.status === 'passed' && FALSIFICATION_OK.has(fm.falsification)) verified = true;
      }
    }
  }
  let status = 'planned';
  if (plans > 0 && summaries >= plans) status = verified ? 'complete' : 'executed';
  else if (summaries > 0) status = 'executing';
  return { found: true, plans, summaries, verified, status };
}

function check(state, planningDir) {
  const phases = [];
  const structural = [];
  for (const p of state.phases || []) {
    const raw = p.status ?? null;
    const norm = raw == null ? null : (ALIASES[raw] || raw);
    const d = deriveFromArtifacts(planningDir, p.number ?? p.id);
    const issues = [];
    if (raw != null && !CANONICAL.has(raw)) issues.push(ALIASES[raw] ? `non-canonical status '${raw}' (alias of '${ALIASES[raw]}')` : `unknown status '${raw}'`);
    let match = null; let legacy = false;
    if (!d.found) issues.push('no phase directory found: status cannot be derived');
    else {
      match = norm === d.status;
      if (!match) {
        if (norm === 'complete' && d.status === 'executed') { legacy = true; issues.push('complete without a passing VERIFICATION (legacy_unverified: evidence unknown)'); }
        else issues.push(`state says '${norm}', artifacts say '${d.status}' (${d.summaries}/${d.plans} summaries${d.verified ? ', verified' : ''})`);
      }
    }
    phases.push({ phase: String(p.number ?? p.id), state_status: raw, derived_status: d.found ? d.status : null, match, legacy_unverified: legacy, issues });
  }
  if (Array.isArray(state.sprints) && (state.phases || []).some((p) => Array.isArray(p.sprints))) structural.push('top-level sprints[] coexists with per-phase sprints[]: two sources of truth');
  if (state.plans !== undefined) structural.push('top-level plans present: legacy scalar/array that diverges from per-phase sprints');
  if (state.schema_version !== 2) structural.push(`schema_version is ${state.schema_version}, current is 2`);
  const bad = phases.filter((p) => p.issues.length);
  // Dry-run projection: what a future writer WOULD change. Never includes
  // legacy_unverified (evidence unknown — needs owner approval to migrate).
  const proposed_rewrites = phases
    .filter((p) => p.derived_status && p.state_status != null && !p.legacy_unverified
      && (ALIASES[p.state_status] || p.state_status) !== p.derived_status)
    .map((p) => ({ phase: p.phase, from: p.state_status, to: p.derived_status }));
  return {
    mode: 'checker_only',
    aligned: bad.length === 0 && structural.length === 0,
    phases_checked: phases.length, matching: phases.filter((p) => p.match === true && !p.issues.length).length,
    with_issues: bad.length, legacy_unverified: phases.filter((p) => p.legacy_unverified).length,
    non_canonical_status: phases.filter((p) => p.issues.some((i) => i.startsWith('non-canonical') || i.startsWith('unknown status'))).length,
    structural, proposed_rewrites, phases: bad,
  };
}

module.exports = { check, deriveFromArtifacts, CANONICAL, ALIASES };
