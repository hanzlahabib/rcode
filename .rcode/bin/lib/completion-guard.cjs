'use strict';
/**
 * completion-guard.cjs — P0-02: a phase may only become `complete` when a
 * VERIFICATION.md with `status: passed` AND `falsification: upheld |
 * human-accepted` exists for it. Shared by `phase complete`,
 * `phase set-status complete` and `state complete-phase` so the three paths
 * cannot drift apart.
 *
 * INTERIM: the frontmatter stamp is plain text and forgeable by any process
 * running as the same user. Real enforcement needs the trusted gate runner
 * (P2-03). `--unverified` is the explicit, recorded escape hatch; config
 * `workflow.completion_guard: off` disables the guard for a release.
 * Stdlib only; ships to consumer projects.
 */
const fs = require('fs');
const path = require('path');

const FALSIFICATION_OK = new Set(['upheld', 'human-accepted']);

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*?)\s*$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

/** Phase directories for a phase ref, tolerating leading zeros ("1" matches "01-x"). */
function phaseDirs(planningDir, phaseRef) {
  const root = path.join(planningDir, 'phases');
  const want = String(phaseRef).replace(/^0+(?=\d)/, '');
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
  return entries
    .filter((e) => e.isDirectory() && String(e.name.match(/^(\d+(?:\.\d+)?)/)?.[1] ?? '').replace(/^0+(?=\d)/, '') === want)
    .map((e) => path.join(root, e.name));
}

function guardDisabled(projectRoot) {
  try {
    const txt = fs.readFileSync(path.join(projectRoot, '.rcode', 'config.yaml'), 'utf8');
    return /^\s*completion_guard:\s*["']?off["']?\s*$/m.test(txt);
  } catch { return false; }
}

/**
 * @returns {{ok: boolean, reason?: string, evidence?: string}}
 */
function checkCompletionEvidence({ planningDir, projectRoot, phaseRef }) {
  if (guardDisabled(projectRoot)) return { ok: true, evidence: 'guard-disabled-by-config' };
  const files = [];
  for (const dir of phaseDirs(planningDir, phaseRef)) {
    for (const f of fs.readdirSync(dir)) {
      if (/VERIFICATION\.md$/i.test(f)) files.push(path.join(dir, f));
    }
  }
  if (files.length === 0) {
    return { ok: false, reason: `no *-VERIFICATION.md found for phase ${phaseRef} (run /rcode-verify-phase)` };
  }
  const problems = [];
  for (const file of files) {
    const fm = frontmatter(fs.readFileSync(file, 'utf8'));
    if (fm.status !== 'passed') { problems.push(`${path.basename(file)}: status is '${fm.status ?? 'missing'}', need 'passed'`); continue; }
    if (!FALSIFICATION_OK.has(fm.falsification)) {
      problems.push(`${path.basename(file)}: falsification is '${fm.falsification ?? 'missing'}', need 'upheld' or 'human-accepted'`);
      continue;
    }
    return { ok: true, evidence: path.relative(projectRoot, file) };
  }
  return { ok: false, reason: problems.join('; ') };
}

/** Throw a typed error unless completion is evidenced or explicitly marked unverified. */
function assertCanComplete(opts, { unverified = false } = {}) {
  const r = checkCompletionEvidence(opts);
  if (r.ok) return { unverified: false, evidence: r.evidence };
  if (unverified) return { unverified: true, evidence: null };
  const err = new Error(
    `Refusing to mark phase ${opts.phaseRef} complete: ${r.reason}. ` +
    `Pass --unverified to record an explicit unverified completion.`);
  err.code = 'GATE_FAILED';
  throw err;
}

module.exports = { checkCompletionEvidence, assertCanComplete, frontmatter };
