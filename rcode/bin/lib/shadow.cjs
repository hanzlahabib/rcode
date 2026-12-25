'use strict';
/**
 * shadow.cjs — P1-05: shadow mode for the execute workflow. Given the phase's
 * plans and the set of plan ids the orchestrator actually chose to start NOW,
 * compute what the scheduler WOULD admit and record the comparison. It changes
 * nothing: no state, no gates, no dispatch. A logging failure is returned as an
 * error record and never as success, and nothing here can mark work complete.
 *
 *   agreement     same set  -> recorded, no action
 *   disagreement  differing -> recorded with both sides; the workflow keeps its own choice
 */
const fs = require('fs');
const path = require('path');
const S = require('./scheduler.cjs');

/** @param plans [{id, wave, has_summary, depends_on, files_list}] from phase-plan-index (files_modified there is a COUNT; files_list is the paths) */
function wouldAdmit(plans, { max_parallel = 3 } = {}) {
  const byId = new Map(plans.map((p) => [p.id, p]));
  const tasks = plans.map((p) => ({
    id: p.id,
    // Plans with a SUMMARY are done; the scheduler's dependency policy is `verified`, and a summary is the legacy verified marker.
    status: p.has_summary ? 'verified' : 'ready',
    depends_on: (p.depends_on || []).filter((d) => byId.has(d)),
    claims: p.files_list || [],
    resources: (p.files_list || []).some((f) => /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/.test(f)) ? ['lockfile'] : [],
  }));
  return S.admit({ tasks, max_parallel });
}

function compare(plans, actual, opts = {}) {
  const would = wouldAdmit(plans, opts);
  const a = [...new Set(actual)].sort(); const w = [...would.admit].sort();
  const missing = w.filter((x) => !a.includes(x)); // scheduler would start these, the orchestrator did not
  const extra = a.filter((x) => !w.includes(x)); // orchestrator starts these, the scheduler would defer
  const why = Object.fromEntries(would.deferred.filter((d) => extra.includes(d.id)).map((d) => [d.id, d.reason]));
  return { agree: missing.length === 0 && extra.length === 0, actual: a, would_admit: w, only_scheduler: missing, only_orchestrator: extra, scheduler_reasons: why, max_parallel: would.max_parallel };
}

/** Append one record to .rcode/shadow/divergence.jsonl. Never throws; a failure is reported, not hidden. */
function record(projectRoot, rec) {
  try {
    const dir = path.join(projectRoot, '.rcode', 'shadow');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'divergence.jsonl'), JSON.stringify({ ts: new Date().toISOString(), ...rec }) + '\n');
    return { recorded: true };
  } catch (e) { return { recorded: false, error: String(e.message).slice(0, 120) }; }
}

function report(projectRoot) {
  let lines = [];
  try { lines = fs.readFileSync(path.join(projectRoot, '.rcode', 'shadow', 'divergence.jsonl'), 'utf8').split('\n').filter(Boolean); } catch { /* none yet */ }
  const recs = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const cmp = recs.filter((r) => r.kind === 'compare');
  return {
    comparisons: cmp.length, agreed: cmp.filter((r) => r.agree).length, diverged: cmp.filter((r) => !r.agree).length,
    errors: recs.filter((r) => r.kind === 'error').length,
    recent_divergences: cmp.filter((r) => !r.agree).slice(-5).map((r) => ({ phase: r.phase, only_scheduler: r.only_scheduler, only_orchestrator: r.only_orchestrator, reasons: r.scheduler_reasons })),
  };
}

module.exports = { wouldAdmit, compare, record, report };
