/**
 * API route handlers — all /api/* endpoints.
 */
const fs = require('fs');
const path = require('path');
const { scanState, scanMemoryBank } = require('./scanner');

function handleApiState(req, res, rcodeDir) {
  const state = scanState(rcodeDir);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  // Compact JSON — pretty-printing roughly doubled the polled payload.
  res.end(JSON.stringify(state));
}

function handleApiFiles(req, res, projectRoot) {
  const PLANNING_DIR = path.join(projectRoot, '.planning');
  const ARTIFACT_DIRS = ['phases', 'brainstorms', 'council-sessions', 'summaries', 'memory'];
  const ROOT_FILES    = ['ROADMAP.md', 'STATE.md', 'PROJECT.md'];

  const groups = [];

  const rootFiles = ROOT_FILES
    .filter(f => { try { fs.accessSync(path.join(PLANNING_DIR, f)); return true; } catch { return false; } })
    .map(f => ({ label: f.replace('.md', ''), path: '.planning/' + f }));
  if (rootFiles.length) groups.push({ group: 'Overview', files: rootFiles });

  for (const dir of ARTIFACT_DIRS) {
    const full = path.join(PLANNING_DIR, dir);

    // For 'phases', create sub-groups per phase directory
    if (dir === 'phases') {
      let phaseDirs;
      try { phaseDirs = fs.readdirSync(full, { withFileTypes: true }); } catch { continue; }
      const subGroups = [];
      for (const pd of phaseDirs) {
        if (!pd.isDirectory() || pd.name.startsWith('.')) continue;
        const phaseDir = path.join(full, pd.name);
        const phaseLabel = pd.name.replace(/^\d+-/, '').replace(/-/g, ' ')
          .replace(/\b\w/g, c => c.toUpperCase());
        const phaseFiles = [];
        function walkPhase(d, prefix, depth) {
          if (depth > 3) return;
          let entries;
          try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
          for (const e of entries) {
            if (e.name.startsWith('.')) continue;
            const rel = prefix + '/' + e.name;
            if (e.isDirectory()) walkPhase(path.join(d, e.name), rel, depth + 1);
            else if (e.isFile() && e.name.endsWith('.md')) {
              const base = e.name.replace('.md', '');
              const sprintMatch = base.match(/^\d{2}-(\d{2})-([A-Z]+)$/);
              const dateMatch   = base.match(/^\d{4}-\d{2}-\d{2}-(.+)$/);
              let fileLabel;
              if (sprintMatch) {
                fileLabel = sprintMatch[2].charAt(0) + sprintMatch[2].slice(1).toLowerCase() + ' ' + parseInt(sprintMatch[1], 10);
              } else if (dateMatch) {
                fileLabel = dateMatch[1].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
              } else if (base === base.toUpperCase() && /^[A-Z_-]+$/.test(base)) {
                fileLabel = base.charAt(0) + base.slice(1).toLowerCase();
              } else {
                fileLabel = base.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
              }
              phaseFiles.push({ label: fileLabel, path: '.planning/phases/' + pd.name + rel });
            }
          }
        }
        walkPhase(phaseDir, '', 0);
        if (phaseFiles.length) {
          subGroups.push({ subGroup: phaseLabel, files: phaseFiles });
        }
      }
      if (subGroups.length) {
        groups.push({ group: 'Phases', subGroups });
      }
      continue;
    }

    const files = [];
    function walkArtifacts(d, prefix, depth) {
      if (depth > 3) return;
      let entries;
      try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.name.startsWith('.')) continue;
        const rel = prefix + '/' + e.name;
        if (e.isDirectory()) walkArtifacts(path.join(d, e.name), rel, depth + 1);
        else if (e.isFile() && e.name.endsWith('.md')) {
          const parentDir = prefix.split('/').filter(Boolean).pop() || '';
          const parentLabel = parentDir
            ? parentDir.replace(/^\d+-/, '').replace(/-/g, ' ') + ' › '
            : '';
          const base = e.name.replace('.md', '');
          const sprintMatch = base.match(/^\d{2}-(\d{2})-([A-Z]+)$/);
          const phaseMatch  = base.match(/^(\d{2})-([A-Z]+)$/);
          const dateMatch   = base.match(/^\d{4}-\d{2}-\d{2}-(.+)$/);
          let fileLabel;
          if (sprintMatch) {
            fileLabel = sprintMatch[2].charAt(0) + sprintMatch[2].slice(1).toLowerCase() + ' ' + parseInt(sprintMatch[1], 10);
          } else if (phaseMatch) {
            fileLabel = phaseMatch[2].charAt(0) + phaseMatch[2].slice(1).toLowerCase() + ' ' + parseInt(phaseMatch[1], 10);
          } else if (dateMatch) {
            fileLabel = dateMatch[1].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
          } else if (base === base.toUpperCase() && /^[A-Z_-]+$/.test(base)) {
            fileLabel = base.charAt(0) + base.slice(1).toLowerCase();
          } else {
            fileLabel = base.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
          }
          files.push({ label: parentLabel + fileLabel, path: '.planning/' + dir + rel });
        }
      }
    }
    walkArtifacts(full, '', 0);
    if (files.length) {
      const groupLabel = dir.charAt(0).toUpperCase() + dir.slice(1).replace(/-/g, ' ');
      groups.push({ group: groupLabel, files });
    }
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(groups));
}

function handleApiFile(req, res, projectRoot, packageRoot) {
  const url = req.url || '';
  const params = new URLSearchParams(url.split('?')[1] || '');
  const relPath = params.get('path') || '';
  if (!relPath) {
    res.writeHead(400); res.end('Missing path parameter'); return;
  }
  // Fix #321: decode URL-encoded characters before resolving
  const decoded = decodeURIComponent(relPath).replace(/^\//, '');

  if (!decoded.endsWith('.md')) {
    res.writeHead(403); res.end('Forbidden: only .md files'); return;
  }

  // Helper: try to read `decoded` relative to `root`; returns content string or null.
  function tryRead(root) {
    const resolved = path.resolve(root, decoded);
    if (!resolved.startsWith(root + path.sep) && resolved !== root) return null;
    let real;
    try { real = fs.realpathSync(resolved); } catch { return null; }
    if (!real.startsWith(root + path.sep) && real !== root) return null;
    try { return fs.readFileSync(resolved, 'utf8'); } catch { return null; }
  }

  // For rcode/agents/ paths fall back to the package install dir when the file
  // doesn't exist under the project root (rcode installed as a dependency).
  const isAgentPath = decoded.startsWith('rcode/agents/');
  let content = tryRead(projectRoot);
  if (content === null && isAgentPath && packageRoot && packageRoot !== projectRoot) {
    content = tryRead(packageRoot);
  }

  if (content === null) {
    res.writeHead(404); res.end('File not found'); return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(content);
}

// Fix #265: hierarchy endpoint
function handleApiHierarchy(req, res, rcodeDir) {
  const state = scanState(rcodeDir);
  let phases = state.raw?.phases || [];

  // When state.json has no registered phases, fall back to disk scan so the
  // hierarchy view is not blank on a fresh install that hasn't run state-sync.
  if (phases.length === 0) {
    const phasesDir = path.join(path.dirname(rcodeDir), '.planning', 'phases');
    try {
      const dirs = fs.readdirSync(phasesDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && !d.name.startsWith('.'))
        .sort((a, b) => a.name.localeCompare(b.name));
      phases = dirs.map(d => {
        const m = d.name.match(/^(\d+)-(.+)$/);
        const id = m ? parseInt(m[1], 10) : d.name;
        const slug = m ? m[2] : d.name;
        const name = slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        return { id, name, status: 'planned', sprints: [] };
      });
    } catch { /* no phases dir — leave phases empty */ }
  }

  const hierarchy = {
    milestone: state.milestone || 'M1',
    phases: phases.map(p => ({
      id: p.id,
      name: p.name,
      status: p.status,
      sprints: (p.sprints || []).map(s => ({
        id: s.id,
        goal: s.goal,
        status: s.status,
        stories: (s.stories || []).map(t => ({
          id: t.id,
          title: t.title,
          status: t.status,
          points: t.points || null,
        })),
      })),
    })),
  };
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(hierarchy));
}

function handleApiMemory(req, res, rcodeDir) {
  const memory = scanMemoryBank(rcodeDir);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(memory));
}

// P3-04: read-only view of the run ledger. Status and counts only: no evidence
// contents, no gate output, no raw events. Unknown/invalid ids are 400/404.
function handleApiRuns(req, res, projectRoot, packageRoot, runId) {
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  let ledger;
  try { ledger = require(path.join(packageRoot, 'rcode', 'bin', 'lib', 'run-ledger.cjs')); } catch { return send(200, { runs: [], note: 'run ledger not available in this install' }); }
  const summarize = (id) => {
    const f = ledger.foldRun(ledger.runDir(projectRoot, id));
    const counts = {};
    for (const t of Object.values(f.tasks)) counts[t.status] = (counts[t.status] || 0) + 1;
    return { id, status: f.run.status, halt_reason: f.run.halt_reason ?? null, started_at: f.run.started_at, counts, event_count: f.event_count, torn_tail: f.torn_tail };
  };
  if (runId == null) {
    let ids = [];
    try { ids = fs.readdirSync(ledger.runsRoot(projectRoot), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { /* no runs */ }
    const runs = []; for (const id of ids) { try { runs.push(summarize(id)); } catch { /* skip unreadable */ } }
    return send(200, { runs });
  }
  let dir;
  try { dir = ledger.runDir(projectRoot, runId); } catch { return send(400, { error: 'invalid run id' }); }
  if (!fs.existsSync(ledger.eventsPath(dir))) return send(404, { error: 'run not found' });
  const f = ledger.foldRun(dir);
  const tasks = Object.values(f.tasks).map((t) => ({
    id: t.id, status: t.status, attempts: t.attempts, claimed_by: t.claimed_by, lease_expired: t.lease_expired,
    verified: t.status === 'verified' ? { accepted_unverified: !!(t.verified && t.verified.accepted_unverified), gates: (t.verified && t.verified.evidence || []).map((e) => e.gate_id) } : null,
    gates: Object.fromEntries(Object.entries(t.gates).map(([g, e]) => [g, e.status])),
  }));
  return send(200, { ...summarize(runId), tasks });
}

// P0-07 / directive §12: the execution POLICY, read-only. Nothing here can change the policy: opting in to running agents
// is a config edit (dashboard.view_only: false), deliberately NOT an endpoint, because this server stays GET/HEAD only.
function handleApiExecPolicy(req, res, projectRoot, packageRoot) {
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const out = { view_only: true, permission_mode: 'acceptEdits', bypass_permissions: false, dispatch: { active: false }, policy: {}, how_to_enable: null };
  try { out.view_only = require('./view-only').isViewOnly(projectRoot); } catch { /* fail closed: view-only */ }
  try { out.permission_mode = require('./permission-mode').permissionMode(projectRoot); out.bypass_permissions = out.permission_mode === 'bypassPermissions'; } catch { /* default */ }
  try {
    const D = require(path.join(packageRoot, 'rcode', 'bin', 'lib', 'dispatch.cjs'));
    const st = D.load(projectRoot);
    if (st) out.dispatch = { active: true, level: st.level, spawn_count: st.spawn_count, max_spawns: st.decision.agents.max_spawns, steps: st.decision.steps, required_gates: st.decision.required_gates, reasons: st.reasons.slice(0, 3), history: st.history.slice(-5) };
  } catch { /* no dispatch module in this install */ }
  out.policy = { host: 'loopback only (Host header allowlist)', token: 'same-origin proof required', writes: 'this server is GET/HEAD only', completion: 'a process exiting 0 is `reported`, never `done`' };
  if (out.view_only) out.how_to_enable = 'Set dashboard.view_only: false in .rcode/config.yaml (or VIEW_ONLY=0), then restart the dashboard.';
  send(200, out);
}

// Parse the keys we surface on agent cards out of an agent definition's
// YAML frontmatter. Deliberately not a YAML parser: top-level `key: value`
// scalar lines are read directly; for `description` (usually a `|` block
// scalar) the first two indented lines are captured as a card-sized summary.
function parseAgentFrontmatter(raw) {
  const meta = { name: null, model: null, tools: [], color: null, description: null };
  if (!raw.startsWith('---')) return meta;
  const end = raw.indexOf('\n---', 3);
  if (end === -1) return meta;
  let inDescription = false;
  const descLines = [];
  for (const line of raw.slice(3, end).split('\n')) {
    const m = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (m) {
      inDescription = false;
      const key = m[1].toLowerCase();
      const value = m[2].trim();
      if (key === 'description') {
        if (value && value !== '|' && value !== '>') descLines.push(value);
        else inDescription = true;
        continue;
      }
      if (!value || value === '|' || value === '>') continue;
      if (key === 'name')  meta.name  = value;
      if (key === 'model') meta.model = value;
      if (key === 'color') meta.color = value;
      if (key === 'tools') meta.tools = value.split(',').map(t => t.trim()).filter(Boolean);
    } else if (inDescription && descLines.length < 2 && /^\s+\S/.test(line)) {
      descLines.push(line.trim());
    }
  }
  meta.description = descLines.join(' ') || null;
  return meta;
}

// Read-only roster metadata for the Agents view. Scans the fixed
// rcode/agents/ directory (no user-supplied paths — nothing to contain) and
// returns one small frontmatter summary per agent .md file. Full prompt
// bodies are NOT included; the client fetches those lazily per agent via the
// existing /api/file handler when a card is opened.
function handleApiAgents(req, res, projectRoot, packageRoot) {
  // Prefer the project's own rcode/agents/ dir; fall back to the package install
  // dir so the drawer works in any project where rcode is an npm dependency.
  let agentsDir = path.join(projectRoot, 'rcode', 'agents');
  let entries = [];
  try { entries = fs.readdirSync(agentsDir, { withFileTypes: true }); } catch { /* ignore */ }
  const mdEntries = entries.filter(e => e.isFile() && e.name.endsWith('.md'));
  if (mdEntries.length === 0 && packageRoot && packageRoot !== projectRoot) {
    agentsDir = path.join(packageRoot, 'rcode', 'agents');
    try { entries = fs.readdirSync(agentsDir, { withFileTypes: true }); } catch { entries = []; }
  }
  const agents = [];
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.md')) continue;
    let raw;
    try { raw = fs.readFileSync(path.join(agentsDir, e.name), 'utf8'); }
    catch { continue; }
    agents.push({ file: e.name, ...parseAgentFrontmatter(raw) });
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(agents));
}

module.exports = { handleApiExecPolicy, handleApiRuns, handleApiState, handleApiFiles, handleApiFile, handleApiHierarchy, handleApiMemory, handleApiAgents };
