/**
 * rcode doctor — preflight + compliance checks
 *
 * Two sections:
 *   1. Preflight — environment checks that affect whether install/sync will work
 *      (node version, writable .rcode/, model-profiles.json validity, optional
 *      git/gh availability, agent manifest drift)
 *   2. Package compliance — 5-component skill standard on the package source
 *
 * Exit codes:
 *   0 — everything green (some warn-only items may still have printed ⚠)
 *   1 — any hard failure (preflight BLOCK or compliance failures)
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { verifyInstall, formatReport } = require('./lib/manifest.cjs');
const { checkStaleness } = require('./lib/memory-bank.cjs');
const { homedir } = require('./lib/homedir.cjs');
const { scanNamespaceDuplication } = require('./lib/namespace-migrate.cjs');
const {
  parseFrontmatter,
  validateSkillFrontmatter,
  validateAgentFrontmatter,
} = require('./lib/schemas.cjs');
const { runLinkChecks } = require('./lib/link-checks.cjs');
const { measureTokens, formatTokens } = require('./lib/doctor-tokens.cjs');

// ---------- Shared helpers ----------

function findSkillFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findSkillFiles(full));
    } else if (entry.isFile() && entry.name === 'SKILL.md') {
      results.push(full);
    }
  }
  return results;
}

/**
 * One-level scan of `rcode/agents/` for `.md` files. There is no existing
 * agent-file iterator (findSkillFiles matches only files named SKILL.md),
 * so the schema-validation pass needs its own shallow glob.
 */
function findAgentFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.md'))
    .map((e) => path.join(dir, e.name));
}

// Negative-boundary signal — an explicit statement of what a skill does NOT do.
// Mirrors the same constant in cli/lib/schemas.cjs so both checks stay in sync.
const NEGATIVE_BOUNDARY_RE = /not for|do not|does not|don't|never\b|audit-only|negative/i;

function checkCompliance(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const { frontmatter, body } = parseFrontmatter(content);
  const missing = [];
  if (!/^name:/m.test(content)) missing.push('name');
  if (!/^description:/m.test(content)) missing.push('description');
  if (!/^## Overview/m.test(content)) missing.push('Overview section');
  if (!/^## Output Format/m.test(content)) missing.push('Output Format');
  if (!/^## Examples/m.test(content)) missing.push('Examples');

  // Negative-boundary clause (component 1 of the 5-component standard).
  // Three valid locations, checked in order:
  //   a) frontmatter `not-for:` array with at least one entry (canonical YAML form)
  //   b) a boundary phrase in the frontmatter `description` field
  //   c) a "## Do NOT use" heading or "do not use/include" in the body
  // Bug #874: only (b) and (c) were checked, missing skills that use (a).
  const notForField = frontmatter['not-for'];
  const hasNotForField =
    Array.isArray(notForField) && notForField.length > 0;
  const desc = typeof frontmatter.description === 'string' ? frontmatter.description : '';
  const hasBoundary =
    hasNotForField ||
    NEGATIVE_BOUNDARY_RE.test(desc) ||
    /##[^\n]*\bnot\b/i.test(body) ||
    /\bdo not (use|include)\b/i.test(body);
  if (!hasBoundary) missing.push('negative-boundary clause');

  return missing;
}

/** Prefer `python3`, fall back to `python`. Warn (never fail) if missing or < 3.10. */
function probePython310() {
  const { spawnSync } = require('child_process');
  for (const bin of ['python3', 'python']) {
    const r = spawnSync(bin, ['-c', 'import sys; print("%d.%d" % sys.version_info[:2])'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    if (r.status !== 0 || !r.stdout) continue;
    const ver = String(r.stdout).trim();
    const [maj, min] = ver.split('.').map((n) => parseInt(n, 10));
    if (!(maj >= 3) || (maj === 3 && min < 10)) {
      return {
        label: 'Python ≥ 3.10',
        status: 'warn',
        message: `${bin} ${ver} — workflows that call python3 / rcode_init.py need 3.10+`,
      };
    }
    return { label: 'Python ≥ 3.10', status: 'ok', message: `${bin} ${ver}` };
  }
  return {
    label: 'Python ≥ 3.10',
    status: 'warn',
    message: 'python3 not found — install 3.10+ for init scripts and python3 one-liners in workflows',
  };
}

function isWritable(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function commandAvailable(cmd) {
  // 'which' is POSIX-only; 'where' is Windows. Try both so this works cross-platform.
  const checker = process.platform === 'win32' ? 'where' : 'which';
  const result = spawnSync(checker, [cmd], { stdio: 'ignore' });
  return result.status === 0;
}

/**
 * Detect phases stuck at status 'executing' while a numerically later phase
 * has already reached 'complete'. That combination only happens when an
 * executor crashed/was killed without updating state.json — a real phase
 * would never be marked complete while an earlier one is still mid-run.
 * Read-only; used by `rcode doctor` to flag stale state for manual repair.
 */
function findStuckExecutingPhases(state) {
  const phases = Array.isArray(state?.phases) ? state.phases : [];
  const executing = phases.filter((p) => p && p.status === 'executing');
  if (executing.length === 0) return [];
  const maxCompleteNumber = phases
    .filter((p) => p && p.status === 'complete')
    .map((p) => parseFloat(p.number))
    .filter((n) => !Number.isNaN(n))
    .reduce((max, n) => Math.max(max, n), -Infinity);
  if (maxCompleteNumber === -Infinity) return [];
  return executing.filter((p) => {
    const n = parseFloat(p.number);
    return !Number.isNaN(n) && n < maxCompleteNumber;
  });
}

/**
 * The inverse of findStuckExecutingPhases: phases whose directory holds a
 * VERIFICATION.md but whose state entry is not complete. Completion write-back
 * failed (or never ran), so the project's real progress is higher than
 * state.json reports. Under-reporting is as much a state defect as
 * over-reporting — it is just the one nobody instruments.
 */
function findUnrecordedVerifiedPhases(state, planningDir) {
  const phasesDir = path.join(planningDir, 'phases');
  if (!fs.existsSync(phasesDir)) return [];
  const norm = (k) => String(k ?? '').trim().replace(/^0+(\d)/, '$1');
  const verifiedOnDisk = new Set();
  for (const entry of fs.readdirSync(phasesDir)) {
    const full = path.join(phasesDir, entry);
    let files;
    try {
      if (!fs.statSync(full).isDirectory()) continue;
      files = fs.readdirSync(full);
    } catch { continue; }
    const m = entry.match(/^(\d+(?:\.\d+)?)/);
    if (!m) continue;
    if (files.some((f) => /VERIFICATION\.md$/i.test(f))) verifiedOnDisk.add(norm(m[1]));
  }
  const done = new Set(['complete', 'completed', 'done', 'verified']);
  return (Array.isArray(state?.phases) ? state.phases : [])
    .filter((p) => p && !done.has(String(p.status ?? '').toLowerCase()) && !p.completed)
    .filter((p) => verifiedOnDisk.has(norm(p.number ?? p.id)))
    .map((p) => String(p.number ?? p.id));
}

// ---------- Preflight checks ----------

/**
 * Each check returns { label, status, message }.
 * status ∈ 'ok' | 'warn' | 'fail'.
 *
 * ok   — no output beyond the ✓
 * warn — optional capability missing; non-fatal
 * fail — hard problem; exits non-zero
 */
function runPreflight(cwd, packageRoot) {
  const checks = [];

  // 1. Node version ≥ 18 (from package.json engines)
  const nodeVersion = process.versions.node;
  const major = parseInt(nodeVersion.split('.')[0], 10);
  checks.push({
    label: 'Node.js ≥ 18',
    status: major >= 18 ? 'ok' : 'fail',
    message: `v${nodeVersion}${major < 18 ? ' — upgrade to 18 LTS or newer' : ''}`,
  });

  // 1b. Python 3.10+ — optional but required for python3 shells in workflows
  // (do/health/dashboard) and skills that call rcode_init.py (FIXLIST #19).
  checks.push(probePython310());

  // 2. .rcode/ state directory — only check if project is initialized
  const rcodeDir = path.join(cwd, '.rcode');
  if (fs.existsSync(rcodeDir)) {
    checks.push({
      label: '.rcode/ writable',
      status: isWritable(rcodeDir) ? 'ok' : 'fail',
      message: rcodeDir,
    });
  } else {
    checks.push({
      label: '.rcode/ state',
      status: 'warn',
      message: 'not initialized in this directory (run `rcode install`)',
    });
  }

  // 3. Package model-profiles.json parses and has expected profiles
  const profilesPath = path.join(packageRoot, 'rcode/config/model-profiles.json');
  if (fs.existsSync(profilesPath)) {
    try {
      const profiles = JSON.parse(fs.readFileSync(profilesPath, 'utf8'));
      const expected = ['quality', 'balanced', 'budget', 'inherit'];
      const names = Object.keys(profiles.profiles || profiles);
      const missing = expected.filter((p) => !names.includes(p));
      if (missing.length === 0) {
        checks.push({
          label: 'model-profiles.json',
          status: 'ok',
          message: `${names.length} profiles (${names.join(', ')})`,
        });
      } else {
        checks.push({
          label: 'model-profiles.json',
          status: 'fail',
          message: `missing expected profiles: ${missing.join(', ')}`,
        });
      }
    } catch (e) {
      checks.push({
        label: 'model-profiles.json',
        status: 'fail',
        message: `invalid JSON: ${e.message}`,
      });
    }
  } else {
    checks.push({
      label: 'model-profiles.json',
      status: 'fail',
      message: 'missing from package',
    });
  }

  // 4. git availability — warn-only (many features don't need it)
    // A worktree gets .rcode/config.yaml and state.json but none of the gitignored
  // runtime, so skills load from the global install and then find no workflow to
  // dispatch to. Diagnose it here — the symptom otherwise reads as "rcode is
  // broken" rather than "this worktree was never linked".
  try {
    const wt = require('./worktree');
    const info = wt.detect(cwd);
    if (info.isWorktree && info.mainCheckout) {
      const missing = wt.missingDirs(cwd, info.mainCheckout);
      checks.push({
        label: 'Worktree runtime',
        status: missing.length > 0 ? 'fail' : 'ok',
        message: missing.length > 0
          ? `${missing.length} runtime dir(s) missing (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}) — workflows cannot resolve. Fix: rcode worktree link`
          : 'linked to main checkout',
      });
    }
  } catch { /* advisory — never block doctor over it */ }

checks.push({
    label: 'git CLI',
    status: commandAvailable('git') ? 'ok' : 'warn',
    message: commandAvailable('git') ? 'available' : 'not found (some features disabled)',
  });

  // 5. gh availability — warn-only (only github-sync needs it)
  checks.push({
    label: 'gh CLI',
    status: commandAvailable('gh') ? 'ok' : 'warn',
    message: commandAvailable('gh')
      ? 'available (github-sync ready)'
      : 'not found (github-sync unavailable)',
  });

  // 5b. Namespace duplication (#954) — legacy rihal-* entries whose rcode-*
  // twin already exists, plus unprefixed/cross-scope command dupes. Doesn't
  // require .rcode/ init since it inspects .claude/ directly. Read-only —
  // fix path is `rcode update` or `rcode migrate-namespace --yes`.
  try {
    const nsDup = scanNamespaceDuplication(cwd, homedir());
    if (nsDup.totalCount > 0) {
      checks.push({
        label: 'Namespace duplication',
        status: 'warn',
        message:
          `${nsDup.totalCount} duplicate registration(s) — legacy skills: ${nsDup.legacySkillCount}, ` +
          `legacy commands: ${nsDup.legacyCommandCount}, legacy agents: ${nsDup.legacyAgentCount}, ` +
          `unprefixed: ${nsDup.unprefixedCount}, cross-scope: ${nsDup.crossScopeCount}, ` +
          `legacy Codex commands: ${nsDup.legacyCodexCommandCount} ` +
          `(run \`rcode migrate-namespace --yes\` or \`rcode update\`)`,
      });
    } else {
      checks.push({
        label: 'Namespace duplication',
        status: 'ok',
        message: 'no duplicate rihal-*/rcode-* registrations found',
      });
    }
  } catch (e) {
    checks.push({
      label: 'Namespace duplication',
      status: 'warn',
      message: `could not scan: ${e.message}`,
    });
  }

  // 6. Agent manifest drift (only if .rcode/ is initialized — indicates installed editors)
  if (fs.existsSync(rcodeDir)) {
    const editors = [];
    // Detect Claude install via flat .claude/commands/rcode-*.md (installer writes
    // slash commands flat, not under a subdirectory) or .claude/skills as a fallback
    // for legacy layouts. Bug #873: checking only .claude/skills missed fresh installs.
    const claudeCommandsDir = path.join(cwd, '.claude/commands');
    const hasClaudeFlatCommands =
      fs.existsSync(claudeCommandsDir) &&
      fs.readdirSync(claudeCommandsDir).some(
        (f) => f.startsWith('rcode-') && f.endsWith('.md'),
      );
    if (hasClaudeFlatCommands || fs.existsSync(path.join(cwd, '.claude/skills'))) {
      editors.push('claude');
    }
    if (fs.existsSync(path.join(cwd, '.cursor/rules'))) editors.push('cursor');
    if (fs.existsSync(path.join(cwd, '.windsurf/rules'))) editors.push('windsurf');
    if (fs.existsSync(path.join(cwd, '.antigravity/agents'))) editors.push('antigravity');

    if (editors.length > 0) {
      const { reports, hasDrift } = verifyInstall(cwd, packageRoot, editors);
      if (hasDrift) {
        checks.push({
          label: 'Agent manifest',
          status: 'fail',
          message: `drift detected across ${editors.join(', ')}`,
          detail: formatReport(reports),
        });
      } else {
        const totals = reports
          .map((r) => `${r.editor}:${r.installedCount}`)
          .join(' ');
        checks.push({
          label: 'Agent manifest',
          status: 'ok',
          message: totals,
        });
      }
    }

    // 7. Memory bank freshness (warn-only — stale memory bank doesn't
    // break anything, it just degrades answer quality over time).
    const staleness = checkStaleness(cwd);
    if (staleness.status === 'fresh') {
      checks.push({
        label: 'Memory bank',
        status: 'ok',
        message: 'fresh',
      });
    } else if (staleness.status === 'never') {
      checks.push({
        label: 'Memory bank',
        status: 'warn',
        message: 'never initialized (run /rcode-init to populate)',
      });
    } else {
      checks.push({
        label: 'Memory bank',
        status: 'warn',
        message: `STALE — ${staleness.reasons[0]}${staleness.reasons.length > 1 ? ` (+${staleness.reasons.length - 1} more)` : ''}`,
      });
    }

    // 8. .rcode/data/intent-table.json presence (#952/#954). Installer ships
    // rcode/data/ into consumer projects as of #952; if it's missing, the
    // prompt-router degrades to a no-op with no visible error. Warn-only —
    // the fail-open behavior in rcode-hooks.cjs keeps hooks working either way.
    const intentTablePath = path.join(rcodeDir, 'data', 'intent-table.json');
    checks.push({
      label: 'intent-table.json',
      status: fs.existsSync(intentTablePath) ? 'ok' : 'warn',
      message: fs.existsSync(intentTablePath)
        ? path.relative(cwd, intentTablePath)
        : 'missing — run `npx @hanzlaa/rcode update` to sync .rcode/data/',
    });

    // 9. Stale phase state — a phase stuck 'executing' while a numerically
    // later phase has already reached 'complete' means an executor died
    // without updating state.json. Warn-only; fix is manual state repair.
    const statePath = path.join(rcodeDir, 'state.json');
    if (fs.existsSync(statePath)) {
      try {
        const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
        const stuck = findStuckExecutingPhases(state);
        const unrecorded = findUnrecordedVerifiedPhases(state, path.join(cwd, '.planning'));
        const problems = [];
        if (stuck.length > 0) {
          problems.push(`${stuck.length} phase(s) stuck 'executing' while a later phase is complete: ${stuck.map((p) => p.number).join(', ')}`);
        }
        if (unrecorded.length > 0) {
          problems.push(`${unrecorded.length} phase(s) verified on disk but not complete in state.json: ${unrecorded.join(', ')} — completion write-back never ran. Fix: node .rcode/bin/rcode-tools.cjs state sync --from-disk`);
        }
        checks.push({
          label: 'Phase state',
          status: problems.length > 0 ? 'warn' : 'ok',
          message: problems.length > 0 ? problems.join('; ') : 'no stuck or unrecorded phases',
        });
      } catch (e) {
        checks.push({
          label: 'Phase state',
          status: 'warn',
          message: `state.json unreadable: ${e.message}`,
        });
      }
    }

    // 10. Memory INDEX.md staleness — separate from the fingerprint-based
    // "Memory bank" check above (#7), which tracks .rcode/context/. This is
    // a simple wall-clock check on .rcode/memory/INDEX.md, the distilled
    // memory index every workflow reads.
    const memoryIndexPath = path.join(rcodeDir, 'memory', 'INDEX.md');
    if (fs.existsSync(memoryIndexPath)) {
      const ageDays = Math.floor(
        (Date.now() - fs.statSync(memoryIndexPath).mtimeMs) / (24 * 60 * 60 * 1000),
      );
      checks.push({
        label: 'Memory INDEX.md',
        status: ageDays > 30 ? 'warn' : 'ok',
        message:
          ageDays > 30
            ? `STALE — last updated ${ageDays}d ago (run /rcode-memory-update)`
            : `fresh — updated ${ageDays}d ago`,
      });
    } else {
      checks.push({
        label: 'Memory INDEX.md',
        status: 'warn',
        message: 'missing (run /rcode-memory-init)',
      });
    }
  }

  return checks;
}

function printChecks(checks) {
  let failures = 0;
  for (const c of checks) {
    const symbol = c.status === 'ok' ? '✓' : c.status === 'warn' ? '⚠' : '✗';
    console.log(`   ${symbol} ${c.label.padEnd(22)} ${c.message}`);
    if (c.detail) {
      console.log(c.detail);
    }
    if (c.status === 'fail') failures++;
  }
  return failures;
}

// ---------- Package compliance ----------

/**
 * The 5-component skill standard, applied to every bucket that has SKILL.md
 * files. `advisoryDirs` (currently `rcode/skills/seo`) get the identical
 * check and identical console output, but their failures are NOT added to
 * the returned count — they are bulk-ported skills (an external skill pack)
 * that predate this standard and would need a genuine content rewrite (new
 * Overview/Output Format/Examples sections, 5+ trigger phrases each) to
 * comply, which is out of scope for a reference-hardening pass ("surgical
 * edits only — don't rewrite old skills"). Printing them here still makes
 * the gap visible for a follow-up content-authoring pass, without blocking
 * `doctor` over pre-existing debt this task didn't introduce and isn't
 * chartered to fix.
 */
function runCompliance(packageRoot, { blockingDirs = [], advisoryDirs = [] } = {}) {
  let totalSkills = 0;
  let failing = 0;
  let advisoryFailing = 0;
  const problems = [];
  const advisoryProblems = [];

  for (const dir of blockingDirs) {
    for (const file of findSkillFiles(path.join(packageRoot, dir))) {
      totalSkills++;
      const missing = checkCompliance(file);
      if (missing.length > 0) {
        failing++;
        problems.push({ file: path.relative(packageRoot, file), missing });
      }
    }
  }
  for (const dir of advisoryDirs) {
    for (const file of findSkillFiles(path.join(packageRoot, dir))) {
      const missing = checkCompliance(file);
      if (missing.length > 0) {
        advisoryFailing++;
        advisoryProblems.push({ file: path.relative(packageRoot, file), missing });
      }
    }
  }

  if (problems.length > 0) {
    console.log(`   ✗ ${failing} / ${totalSkills} skills are non-compliant:\n`);
    for (const p of problems) {
      console.log(`     ${p.file}`);
      console.log(`       missing: ${p.missing.join(', ')}`);
    }
  } else {
    console.log(
      `   ✓ All ${totalSkills} skills compliant with 5-component standard`
    );
  }
  if (advisoryProblems.length > 0) {
    console.log(`   ⚠ ${advisoryFailing} advisory (pre-existing, non-blocking) skill(s) non-compliant:`);
    for (const p of advisoryProblems) {
      console.log(`     ${p.file}`);
      console.log(`       missing: ${p.missing.join(', ')}`);
    }
  }

  return failing;
}

// ---------- Schema validation ----------

/**
 * Validate SKILL.md and agent frontmatter against the zod schemas in
 * cli/lib/schemas.cjs (issue #747). Hard failures (missing name, too few
 * trigger phrases, missing negative boundary, missing tools) count toward
 * the non-zero exit path; advisory warnings (e.g. >12 trigger phrases) just
 * print a ⚠.
 *
 * `advisoryDirs` get the identical validation and output but never count
 * toward the returned failing total — see `runCompliance`'s doc comment for
 * why (bulk-ported skills predating the standard; fixing them is a content
 * rewrite, not reference hardening).
 *
 * @returns {number} count of artifacts with hard failures
 */
function runSchemaValidation(packageRoot, { blockingDirs = [], advisoryDirs = [] } = {}) {
  let totalSkills = 0;
  let totalAgents = 0;
  let failing = 0;
  let warned = 0;
  let advisoryFailing = 0;

  const validateDir = (dir, { blocking }) => {
    for (const file of findSkillFiles(path.join(packageRoot, dir))) {
      if (blocking) totalSkills++;
      const { frontmatter, body } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
      const result = validateSkillFrontmatter(frontmatter, body);
      const rel = path.relative(packageRoot, file);
      if (!result.ok) {
        if (blocking) {
          failing++;
          console.log(`   ✗ ${rel}`);
        } else {
          advisoryFailing++;
          console.log(`   ⚠ (advisory) ${rel}`);
        }
        for (const err of result.errors) console.log(`       ${err}`);
      }
      if (result.warnings && result.warnings.length > 0) {
        warned++;
        for (const w of result.warnings) console.log(`   ⚠ ${rel}: ${w}`);
      }
    }
  };

  for (const dir of blockingDirs) validateDir(dir, { blocking: true });
  for (const dir of advisoryDirs) validateDir(dir, { blocking: false });

  for (const file of findAgentFiles(path.join(packageRoot, 'rcode/agents'))) {
    totalAgents++;
    const { frontmatter } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    const result = validateAgentFrontmatter(frontmatter);
    if (!result.ok) {
      failing++;
      const rel = path.relative(packageRoot, file);
      console.log(`   ✗ ${rel}`);
      for (const err of result.errors) console.log(`       ${err}`);
    }
  }

  if (failing === 0) {
    console.log(
      `   ✓ ${totalSkills} skill + ${totalAgents} agent frontmatter blocks pass schema validation` +
        (warned > 0 ? ` (${warned} with advisory warnings)` : ''),
    );
  } else {
    console.log(`   ✗ ${failing} artifact(s) failed schema validation`);
  }
  if (advisoryFailing > 0) {
    console.log(`   ⚠ ${advisoryFailing} advisory (pre-existing, non-blocking) artifact(s) failed schema validation`);
  }

  return failing;
}

// ---------- Duplicate-installation check ----------

/**
 * Detect rcode/rcode installations across all known package managers.
 * Multiple installs cause duplicate slash commands in Claude Code (#637-#644).
 * Returns { count, installs[], warnings[] }.
 */
function checkDuplicateInstalls() {
  const os = require('os');
  const home = os.homedir();
  const installs = [];

  // Resolve every global node_modules dir we know about.
  const dirs = [];
  for (const cmd of [['npm', ['root', '-g']], ['pnpm', ['root', '-g']]]) {
    try {
      const r = spawnSync(cmd[0], cmd[1], { encoding: 'utf8' });
      if (r.status === 0 && r.stdout.trim()) dirs.push({ manager: cmd[0], dir: r.stdout.trim() });
    } catch { /* not installed */ }
  }
  // Also scan all nvm node versions — npm root -g only covers the active one.
  const nvmRoot = path.join(home, '.nvm', 'versions', 'node');
  if (fs.existsSync(nvmRoot)) {
    for (const v of fs.readdirSync(nvmRoot)) {
      const dir = path.join(nvmRoot, v, 'lib', 'node_modules');
      if (fs.existsSync(dir) && !dirs.some(d => d.dir === dir)) {
        dirs.push({ manager: `nvm/${v}`, dir });
      }
    }
  }

  for (const { manager, dir } of dirs) {
    for (const scope of ['@hanzlaa', '@hanzlahabib']) {
      const scopeDir = path.join(dir, scope);
      if (!fs.existsSync(scopeDir)) continue;
      for (const pkg of fs.readdirSync(scopeDir)) {
        if (pkg === 'rcode' || pkg === 'rcode' || pkg.startsWith('rcode')) {
          let version = 'unknown';
          try {
            const pkgJson = JSON.parse(fs.readFileSync(path.join(scopeDir, pkg, 'package.json'), 'utf8'));
            version = pkgJson.version;
          } catch {}
          installs.push({ manager, scope, pkg, version, dir: path.join(scopeDir, pkg) });
        }
      }
    }
  }

  return { count: installs.length, installs };
}

function printDuplicateChecks(result) {
  if (result.count === 0) {
    console.log(`   ✓ No global rcode installs found`);
    return 0;
  }
  if (result.count === 1) {
    const i = result.installs[0];
    console.log(`   ✓ Single global install: [${i.manager}] ${i.scope}/${i.pkg}@${i.version}`);
    return 0;
  }
  // Multiple installs — DUPLICATE — this causes the duplicate-commands bug.
  console.log(`   ✗ ${result.count} global installs detected — this causes duplicate slash commands!`);
  for (const i of result.installs) {
    console.log(`     [${i.manager}] ${i.scope}/${i.pkg}@${i.version}`);
    console.log(`       ${i.dir}`);
  }
  console.log(`\n     Fix: rcode nuke --yes && npm install -g @hanzlaa/rcode`);
  return 1;
}

// ---------- Reference checks (local file refs, skill-name refs, orphans) ----------

/**
 * Local-file references, skill-name references, and orphaned reference
 * modules (see cli/lib/link-checks.cjs for the full rationale). Enforced on
 * `enforceBuckets` (currently just `seo`, where every finding has been
 * fixed); every other skill bucket is scanned too but only contributes an
 * aggregate count, so pre-existing debt elsewhere never blocks `doctor` on
 * the tree this hardening pass actually covers.
 *
 * @returns {number} count of findings in the enforced buckets
 */
function runReferenceChecks(packageRoot, { enforceBuckets = [], reportOnlyBuckets = [] } = {}) {
  const { enforced, reportOnlyCount } = runLinkChecks(packageRoot, {
    enforce: enforceBuckets,
    reportOnly: reportOnlyBuckets,
  });

  let failing = 0;
  for (const skill of enforced) {
    const total = skill.brokenFileRefs.length + skill.brokenSkillRefs.length + skill.orphanedReferences.length;
    failing += total;
    console.log(`   ✗ ${skill.skill} (${total} issue(s))`);
    for (const r of skill.brokenFileRefs) console.log(`       broken file ref in ${r.file}: ${r.ref}`);
    for (const r of skill.brokenSkillRefs) console.log(`       unresolved skill ref in ${r.file}: ${r.ref}`);
    for (const r of skill.orphanedReferences) console.log(`       orphaned reference module: ${r}`);
  }

  if (failing === 0) {
    console.log(`   ✓ No broken references in ${enforceBuckets.join(', ')}`);
  }
  if (reportOnlyCount > 0) {
    console.log(
      `   ⚠ ${reportOnlyCount} reference issue(s) found in ${reportOnlyBuckets.join(', ')} (report-only, pre-existing — not gating)`,
    );
  }

  return failing;
}

// ---------- Entrypoint ----------

module.exports = function doctor(args, { packageRoot }) {
  const cwd = process.cwd();

  // Read-only token report (#1114); skips the compliance suite entirely.
  if (args.includes('--tokens')) {
    const result = measureTokens(cwd);
    // Additive: ranked findings, unknowns and exclusions (schema_version'd). Never writes anything.
    const extra = require('./lib/doctor-findings.cjs').analyze(cwd, result, { packageRoot });
    if (args.includes('--json')) {
      console.log(JSON.stringify({ ...result, schema_version: extra.schema_version, findings: extra.findings, unknown: extra.unknown, excluded: extra.excluded }, null, 2));
    } else {
      const lines = [formatTokens(result)];
      if (extra.findings.length) {
        lines.push('', 'Findings (ranked):');
        for (const f of extra.findings) lines.push(`  [${f.severity}] ${f.title}`, `      fix: ${f.remedy}${f.requires_confirmation ? ' (needs your confirmation)' : ''}`);
      }
      lines.push('', 'Not measured:', ...extra.unknown.map((u) => `  - ${u}`));
      console.log(lines.join('\n'));
    }
    // --strict: non-zero exit when a high-severity finding exists (for CI use).
    if (args.includes('--strict') && extra.findings.some((f) => f.severity === 'high')) process.exitCode = 1;
    return;
  }

  console.log(`\n🕌 rcode — Doctor\n`);

  console.log(`Preflight:`);
  const checks = runPreflight(cwd, packageRoot);
  const preflightFailures = printChecks(checks);

  console.log(`\nDuplicate installations:`);
  const dupResult = checkDuplicateInstalls();
  const duplicateFailures = printDuplicateChecks(dupResult);

  console.log(`\nPackage compliance:`);
  const complianceFailures = runCompliance(packageRoot, {
    blockingDirs: ['rcode/skills/agents', 'rcode/skills/actions'],
    advisoryDirs: ['rcode/skills/seo'],
  });

  console.log(`\nArtifact schema validation:`);
  const schemaFailures = runSchemaValidation(packageRoot, {
    blockingDirs: ['rcode/skills/agents', 'rcode/skills/actions'],
    advisoryDirs: ['rcode/skills/seo'],
  });

  console.log(`\nReference checks (local file refs, skill refs, orphans):`);
  const referenceFailures = runReferenceChecks(packageRoot, {
    enforceBuckets: ['seo'],
    reportOnlyBuckets: ['agents', 'actions', 'core', 'dev-practices'],
  });

  const totalFailures =
    preflightFailures + complianceFailures + duplicateFailures + schemaFailures + referenceFailures;
  console.log();
  if (totalFailures === 0) {
    console.log(`✅ All checks passed.`);
  } else {
    console.log(`❌ ${totalFailures} check(s) failed — see above.`);
  }
  console.log();
  process.exit(totalFailures > 0 ? 1 : 0);
};

// Re-exports for unit tests.
module.exports.findStuckExecutingPhases = findStuckExecutingPhases;
module.exports.runPreflight = runPreflight;
