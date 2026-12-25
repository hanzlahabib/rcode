/**
 * Verify — schema drift detection.
 *
 * Scans git commits whose subject matches the NNN- prefix for the supplied
 * phase. For each commit that touches schema.prisma (or *.sql), we check
 * whether prisma/migrations/ gained a new directory in the same or a later
 * commit on the same branch. Missing migration directories → drift.
 */

const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

function git(args, cwd) {
  // No shell: args is a whitespace-separated string of simple tokens (hashes,
  // fixed flags); it is split into an argv array so nothing is shell-interpreted.
  try {
    return execFileSync('git', args.split(/\s+/).filter(Boolean), { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    return '';
  }
}

function commitsForPhase(projectRoot, phaseNum) {
  // Look for commit subjects starting with NN- or NNN- matching the phase.
  const log = git(`log --pretty=format:%H%x09%s`, projectRoot);
  if (!log) return [];
  // Issue #652 — accept both unpadded ('8-1') and legacy padded ('08-01')
  // commit prefixes so verify still works on projects that were created
  // before the no-leading-zeros rule.
  const num = String(phaseNum);
  const padded = num.padStart(2, '0');
  const alt = num === padded ? num : `(?:${num}|${padded})`;
  const re = new RegExp(`(^|[^0-9])${alt}-\\d+`);
  const commits = [];
  for (const line of log.split('\n')) {
    const [hash, ...rest] = line.split('\t');
    const subject = rest.join('\t');
    if (re.test(subject)) commits.push({ hash, subject });
  }
  return commits.reverse(); // oldest-first
}

function filesChanged(projectRoot, hash) {
  const out = git(`show --name-only --pretty=format: ${hash}`, projectRoot);
  return out.split('\n').map((l) => l.trim()).filter(Boolean);
}

function migrationsAddedIn(projectRoot, hash) {
  // List added files under prisma/migrations/ for this commit, then extract
  // unique migration directory names.
  const out = git(`show --name-status --pretty=format: ${hash}`, projectRoot);
  const dirs = new Set();
  for (const line of out.split('\n')) {
    const parts = line.split(/\s+/);
    const status = parts[0];
    const file = parts[parts.length - 1];
    if (!file) continue;
    if (status.startsWith('A') && file.startsWith('prisma/migrations/')) {
      const seg = file.split('/')[2];
      if (seg) dirs.add(seg);
    }
  }
  return [...dirs];
}

function cmdSchemaDrift(projectRoot, phaseNum, opts = {}) {
  if (!phaseNum) throw new Error('Usage: verify schema-drift <phase> [--block]');
  const commits = commitsForPhase(projectRoot, phaseNum);

  const driftFiles = [];
  const missingMigrations = [];
  let migrationsAvailable = new Set();

  // First pass: collect all migration dirs that exist across all phase commits
  // plus any that exist on disk currently.
  for (const c of commits) {
    for (const d of migrationsAddedIn(projectRoot, c.hash)) migrationsAvailable.add(d);
  }

  for (const c of commits) {
    const files = filesChanged(projectRoot, c.hash);
    const schemaTouched = files.filter((f) => f === 'schema.prisma' || f.endsWith('/schema.prisma') || f.endsWith('.sql'));
    if (schemaTouched.length === 0) continue;

    // Any migration added in this commit OR any later phase commit?
    const added = migrationsAddedIn(projectRoot, c.hash);
    const laterIdx = commits.findIndex((x) => x.hash === c.hash);
    let laterAdded = [...added];
    for (let i = laterIdx + 1; i < commits.length; i++) {
      laterAdded.push(...migrationsAddedIn(projectRoot, commits[i].hash));
    }
    if (laterAdded.length === 0) {
      for (const f of schemaTouched) {
        driftFiles.push({ commit: c.hash.slice(0, 10), file: f, subject: c.subject });
      }
      missingMigrations.push({ commit: c.hash.slice(0, 10), subject: c.subject });
    }
  }

  const driftDetected = driftFiles.length > 0;
  return {
    drift_detected: driftDetected,
    blocking: Boolean(opts.block) && driftDetected,
    drift_files: driftFiles,
    missing_migrations: missingMigrations,
    commits_scanned: commits.length,
    phase: String(phaseNum),
  };
}


// ---- P2-04: verify artifacts / key-links ---------------------------------
// must_haves entries are free-form. We check only what can be PROVEN (a named
// path exists and is not a stub; a link's source file mentions its target) and
// report everything else as `unchecked`: never as passed.

/** Read must_haves.<key> list items from a SPRINT.md frontmatter (inline [a, b] or `- item` block). */
function readMustHaves(file, key) {
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return [];
  const lines = m[1].split('\n');
  const start = lines.findIndex((l) => /^must_haves:\s*$/.test(l));
  if (start === -1) return [];
  const items = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\S/.test(lines[i])) break; // left the must_haves block
    const k = lines[i].match(/^\s+([a-z_]+):\s*(.*)$/);
    if (!k || k[1] !== key) continue;
    if (k[2].startsWith('[')) {
      let raw = k[2];
      while (!raw.includes(']') && i + 1 < lines.length) raw += ' ' + lines[++i].trim();
      const inner = raw.slice(1, raw.lastIndexOf(']'));
      for (const part of inner.split(/,(?=(?:[^"']*["'][^"']*["'])*[^"']*$)/)) {
        const v = part.trim().replace(/^["']|["']$/g, '');
        if (v) items.push(v);
      }
    } else {
      while (i + 1 < lines.length && /^\s+-\s+/.test(lines[i + 1])) items.push(lines[++i].replace(/^\s+-\s+/, '').trim().replace(/^["']|["']$/g, ''));
    }
  }
  return items;
}

const PATH_RE = /(?:^|[\s`(])((?:\.{0,2}\/)?[\w@.-]+(?:\/[\w@.\-\[\]()]+)*\.[A-Za-z0-9]{1,8})(?=$|[\s`),:;])/;
const STUB_RE = /\b(?:NotImplemented(?:Error)?|TODO: implement|not implemented|throw new Error\(['"]todo)/i;

function insideProject(root, rel) {
  const abs = path.resolve(root, rel);
  const base = path.resolve(root);
  return abs === base || abs.startsWith(base + path.sep) ? abs : null;
}

function cmdArtifacts(projectRoot, planPath) {
  if (!planPath) throw new Error('verify artifacts requires a SPRINT.md path');
  const entries = readMustHaves(path.resolve(projectRoot, planPath), 'artifacts');
  const artifacts = entries.map((entry) => {
    const pm = entry.match(PATH_RE);
    if (!pm) return { entry, path: null, exists: null, issues: [], passed: false, status: 'unchecked', detail: 'no file path in this entry; cannot verify automatically' };
    const abs = insideProject(projectRoot, pm[1]);
    if (!abs) return { entry, path: pm[1], exists: false, issues: ['path escapes the project'], passed: false, status: 'failed' };
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return { entry, path: pm[1], exists: false, issues: [], passed: false, status: 'missing' };
    const body = fs.readFileSync(abs, 'utf8');
    const lines = body.split('\n').filter((l) => l.trim()).length;
    const issues = [];
    if (lines < 3) issues.push(`Only ${lines} non-empty line(s)`);
    if (STUB_RE.test(body)) issues.push('Contains a stub marker');
    return { entry, path: pm[1], exists: true, issues, passed: issues.length === 0, status: issues.length ? 'stub' : 'verified' };
  });
  const passed = artifacts.filter((a) => a.passed).length;
  const unchecked = artifacts.filter((a) => a.status === 'unchecked').length;
  return { all_passed: artifacts.length > 0 && passed === artifacts.length, passed, unchecked, total: artifacts.length, artifacts };
}

function cmdKeyLinks(projectRoot, planPath) {
  if (!planPath) throw new Error('verify key-links requires a SPRINT.md path');
  const entries = readMustHaves(path.resolve(projectRoot, planPath), 'key_links');
  const links = entries.map((entry) => {
    const sides = entry.split(/\s*(?:→|->|=>)\s*/);
    const from = sides[0] && sides[0].match(PATH_RE);
    const to = sides[1] && sides[1].match(PATH_RE);
    if (sides.length < 2 || !from || !to) return { entry, verified: false, status: 'unchecked', detail: 'expected "<file> -> <file>"; cannot verify automatically' };
    const fa = insideProject(projectRoot, from[1]);
    const ta = insideProject(projectRoot, to[1]);
    if (!fa || !fs.existsSync(fa)) return { entry, from: from[1], to: to[1], verified: false, status: 'not_wired', detail: 'source file not found' };
    if (!ta || !fs.existsSync(ta)) return { entry, from: from[1], to: to[1], verified: false, status: 'not_wired', detail: 'target file not found' };
    const src = fs.readFileSync(fa, 'utf8');
    const stem = path.basename(to[1]).replace(/\.[^.]+$/, '');
    const refs = src.includes(path.basename(to[1])) || new RegExp(`\\b${stem.replace(/[^\w]/g, '\\$&')}\\b`).test(src);
    return { entry, from: from[1], to: to[1], verified: refs, status: refs ? 'wired' : 'not_wired', detail: refs ? 'source references target' : 'Pattern not found: source does not mention the target' };
  });
  const verified = links.filter((l) => l.verified).length;
  return { all_verified: links.length > 0 && verified === links.length, verified, unchecked: links.filter((l) => l.status === 'unchecked').length, total: links.length, links };
}

function dispatch(projectRoot, subArgs) {
  const sub = subArgs[0];
  const rest = subArgs.slice(1);
  switch (sub) {
    case 'schema-drift': {
      const phase = rest[0];
      const block = rest.includes('--block');
      return cmdSchemaDrift(projectRoot, phase, { block });
    }
    case 'artifacts': return cmdArtifacts(projectRoot, rest[0]);
    case 'key-links': return cmdKeyLinks(projectRoot, rest[0]);
    case 'run': return require('./verify-run.cjs').runPhase(projectRoot, require('node:path').resolve(projectRoot, rest[0] || ''));
    default:
      throw new Error(`Unknown verify subcommand: ${sub}. Valid: schema-drift, artifacts, key-links, run`);
  }
}

module.exports = { dispatch, cmdSchemaDrift, cmdArtifacts, cmdKeyLinks, readMustHaves };
