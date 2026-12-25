#!/usr/bin/env node
/**
 * Majlis — rcode Dashboard Server
 *
 * View-only Node server that scans .rcode/ directory and renders
 * a live HTML dashboard showing project state, phases, progress,
 * decisions, and artifacts.
 *
 * VIEW-ONLY by design. No CRUD. No database. Source of truth is files.
 *
 * Architecture:
 *   server/dashboard.js          - HTTP server + routing (this file)
 *   server/lib/scanner.js        - State scanning from .rcode/
 *   server/lib/api.js            - API route handlers
 *   server/lib/html/shell.js     - HTML page composition
 *   server/lib/html/css.js       - All CSS styles
 *   server/lib/html/client.js    - Client-side JS (routing, rendering, etc.)
 *
 * Run: node server/dashboard.js
 * Stop: kill $(ss -ltnp 'sport = :7717' | awk 'NR>1{match($6,/pid=([0-9]+)/,m); print m[1]}')
 */

const http    = require('http');
const path    = require('path');
const fs      = require('fs');
const os      = require('os');
const crypto  = require('crypto');
const { fork } = require('child_process');

// Client JS modules live here and are served verbatim at /js/<name>.js
const CLIENT_DIR = path.join(__dirname, 'lib', 'html', 'client');

const { scanState } = require('./lib/scanner');
const { handleApiState, handleApiFiles, handleApiFile, handleApiHierarchy, handleApiMemory, handleApiAgents, handleApiRuns, handleApiExecPolicy } = require('./lib/api');
const { renderHtml } = require('./lib/html/shell');
const { isViewOnly } = require('./lib/view-only');
const { hostAllowed, sameOriginProof } = require('./lib/host-guard');

// ---------- Configuration ----------
let PORT = parseInt(process.env.PORT || '7717', 10);
// #1037 — the orchestrator's actual port is NOT known until the child process
// reports back over IPC that it bound successfully (see spawnOrchestrator()).
// null means "no orchestrator is currently running for this dashboard" — the
// client must render orchestration as disabled rather than guess a port.
// NEVER default this to a constant like 7718: that constant may be another
// project's dashboard's orchestrator.
let orchPort = null;
const RCODE_DIR = process.env.RCODE_DIR || path.join(process.cwd(), '.rcode');
const PROJECT_ROOT = path.dirname(RCODE_DIR);
// Fallback root for agent prompts when rcode is installed as a package (not run
// from inside the rcode source repo). server/dashboard.js lives at <pkg>/server/,
// so <pkg> is one level up.
const PACKAGE_ROOT = path.join(__dirname, '..');

// Shared orchestrator token — passed to the orchestrator via env and embedded
// in the HTML. Persisted to ~/.rcode/orch-token so it stays STABLE across
// dashboard restarts; otherwise every restart invalidates the token baked
// into already-open browser tabs and their API calls 401.
function loadOrchToken() {
  if (process.env.ORCH_TOKEN) return process.env.ORCH_TOKEN;
  const tokenFile = path.join(os.homedir(), '.rcode', 'orch-token');
  try {
    const existing = fs.readFileSync(tokenFile, 'utf8').trim();
    if (existing) return existing;
  } catch { /* not yet created */ }
  const token = crypto.randomBytes(24).toString('hex');
  try {
    fs.mkdirSync(path.dirname(tokenFile), { recursive: true });
    fs.writeFileSync(tokenFile, token, { mode: 0o600 });
  } catch { /* non-fatal — fall back to an in-memory token */ }
  return token;
}
const ORCH_TOKEN = loadOrchToken();

// ---------- HTTP Server ----------
// Every request runs through a try/catch so an unanticipated throw inside a
// handler (e.g. a pathological .planning tree in the scanner) returns a 500
// instead of crashing the whole server process.
const server = http.createServer((req, res) => {
  try {
    handleRequest(req, res);
  } catch (err) {
    console.error('[dashboard] request handler failed:', err && err.stack || err);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal server error');
  }
});

// #917 — return false when the request carries an Origin/Referer header that
// points at a host other than this dashboard. A missing Origin (typical for a
// same-origin GET) is allowed. This blocks cross-origin browser exfiltration of
// the orchestrator token without breaking the dashboard's own fetches.
function sameOrigin(req) {
  const h = req.headers || {};
  const candidate = h.origin || h.referer;
  if (!candidate) return true; // no Origin/Referer → same-origin GET or non-browser
  try {
    const host = new URL(candidate).host; // e.g. "localhost:7717"
    const allowed = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
    return allowed.has(host);
  } catch {
    return false; // unparseable Origin → reject
  }
}

function handleRequest(req, res) {
  const method = req.method || 'GET';
  // P0-07: refuse a rebound hostname before anything else (DNS-rebinding defence).
  if (!hostAllowed(req, [PORT])) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden: unexpected Host header');
    return;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain', 'Allow': 'GET, HEAD' });
    res.end('Method not allowed');
    return;
  }

  const url = req.url || '/';

  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', mode: 'live', rcode_dir: RCODE_DIR }));
    return;
  }

  if (url === '/api/state') {
    handleApiState(req, res, RCODE_DIR);
    return;
  }

  if (url === '/api/files') {
    handleApiFiles(req, res, PROJECT_ROOT);
    return;
  }

  if (url === '/api/runs' || /^\/api\/runs\/[^/?#]+$/.test(url)) {
    handleApiRuns(req, res, PROJECT_ROOT, PACKAGE_ROOT, url === '/api/runs' ? null : decodeURIComponent(url.slice('/api/runs/'.length)));
    return;
  }

  if (url === '/api/exec-policy') {
    handleApiExecPolicy(req, res, PROJECT_ROOT, PACKAGE_ROOT);
    return;
  }

  if (url === '/api/agents') {
    handleApiAgents(req, res, PROJECT_ROOT, PACKAGE_ROOT);
    return;
  }

  if (url.startsWith('/api/file')) {
    handleApiFile(req, res, PROJECT_ROOT, PACKAGE_ROOT);
    return;
  }

  if (url === '/api/hierarchy') {
    handleApiHierarchy(req, res, RCODE_DIR);
    return;
  }

  if (url === '/api/memory') {
    handleApiMemory(req, res, RCODE_DIR);
    return;
  }

  // Lets the client fetch the current orchestrator token at runtime, so a
  // long-open tab can self-heal instead of 401'ing if the token ever drifts.
  // #917 — same-origin guard: a cross-origin page (e.g. a malicious site open
  // in another tab) must not be able to fetch the orchestrator token via the
  // browser and then drive the orchestrator. Browsers always attach an Origin
  // header on cross-origin fetches; same-origin GETs typically omit it. So we
  // reject only when an Origin is PRESENT and does not match our own host.
  if (url === '/api/orch-token') {
    // P0-07: positive proof of same-origin is required; a request with no Origin/Referer and no
    // Sec-Fetch-Site: same-origin (curl, a script) no longer gets the token.
    if (!sameOrigin(req) || !sameOriginProof(req, [PORT])) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'cross-origin request rejected' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ token: ORCH_TOKEN, orchPort, projectRoot: PROJECT_ROOT }));
    return;
  }

  if (url.startsWith('/js/')) {
    const name = url.slice(4).split('?')[0];
    // Allow nested subdirectories (e.g. components/App.js, views/Foo.js,
    // components/dashboard/ProgressDonut.js) while still rejecting traversal.
    // The regex limits each segment to word chars, dots, and hyphens; the
    // resolved-path check below is the real traversal guard (a `..` segment
    // would pass this pattern but fail the CLIENT_DIR containment check).
    if (!/^(?:[\w.-]+\/)*[\w.-]+\.js$/.test(name)) { res.writeHead(404); res.end('Not found'); return; }
    // Defense-in-depth: resolved path must stay inside CLIENT_DIR even after
    // any OS-level resolution (handles encoded traversal the regex might miss).
    const resolved = path.resolve(CLIENT_DIR, name);
    if (!resolved.startsWith(CLIENT_DIR + path.sep) && resolved !== CLIENT_DIR) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    fs.readFile(resolved, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, {
        'Content-Type':  'application/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      });
      res.end(data);
    });
    return;
  }

  if (url === '/' || url === '/index.html') {
    const state = scanState(RCODE_DIR);
    // #967 — hide Run/Stop/Clean affordances in view-only mode. This is a UI
    // convenience only; the actual refusal happens server-side in
    // orchestrator.js's POST /api/run handler regardless of this flag.
    // #1037 — orchPort (not ORCH_PORT) so we never advertise an orchestrator
    // this process did not spawn; null renders orchestration as disabled.
    const html = renderHtml(state, ORCH_TOKEN, orchPort, PROJECT_ROOT, isViewOnly(PROJECT_ROOT));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(html);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
}

// If PORT is already taken (e.g. another dashboard instance is running),
// retry on the next port up rather than crashing on an unhandled 'error' event.
const MAX_PORT_ATTEMPTS = 20;
let portAttempts = 0;

server.on('error', err => {
  if (err.code === 'EADDRINUSE' && portAttempts < MAX_PORT_ATTEMPTS) {
    portAttempts++;
    console.log(`[dashboard] port ${PORT} in use, trying ${PORT + 1}...`);
    PORT++;
    server.listen(PORT, '127.0.0.1');
    return;
  }
  console.error('[dashboard] server error:', err.message);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  // #967 — view-only mode must stop the write-capable orchestrator from ever
  // starting, not just refuse its POST routes once it's up: a live orchestrator
  // process is itself the thing that can spawn --dangerously-skip-permissions
  // agents. Hiding the UI buttons or 403'ing /api/run after the fact still
  // leaves the process reachable to anything that can read the token.
  const viewOnly = isViewOnly(PROJECT_ROOT);
  console.log(`\n🕌 Majlis (مجلس) — rcode Dashboard`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`   👉 OPEN THIS:  http://localhost:${PORT}`);
  if (viewOnly) {
    console.log(`   Mode:          view-only (read only, the default) — orchestrator NOT started`);
    console.log(`   Run agents:    opt in with  dashboard.view_only: false  in .rcode/config.yaml (or VIEW_ONLY=0), then restart`);
  } else {
    console.log(`   Mode:          live (read + orchestration) — starts a SECOND local process`);
    console.log(`   Disclosure:    orchestrator is an internal API on a separate port (not the URL above)`);
  }
  console.log(`   Scanning:      ${RCODE_DIR}`);
  console.log(`   Refresh:       30s soft poll`);
  if (!viewOnly) {
    console.log(`   Orch scan:     will bind near ${PORT + 1} (watch for "[orch] orchestrator ready (port N)" below)`);
  }
  console.log(`   Stop:          kill $(ss -ltnp 'sport = :${PORT}' | awk 'NR>1{match($6,/pid=([0-9]+)/,m); print m[1]}')`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`);
  if (viewOnly) return;
  // #1037 — spawn the orchestrator only now that PORT has SETTLED (any
  // EADDRINUSE retries above have already run their course by the time this
  // 'listening' callback fires). Spawning it earlier would derive its port
  // from a PORT value that might still change underneath it.
  ensurePty(spawnOrchestrator);
});

// ── Ensure interactive-terminal native module is present ─────────
// @lydell/node-pty is an optionalDependency, so it can be absent if the
// package was installed with --omit=optional or a partial CI install.
// It ships prebuilt binaries (no node-gyp), so fetching it is a fast,
// no-compile, one-time step. Runs async — the dashboard never blocks; the
// orchestrator is spawned via the callback once the install settles.
// Failure is non-fatal: the terminal just degrades with a clear message.
function ensurePty(done) {
  try { require.resolve('@lydell/node-pty'); done(); return; } catch {}

  // #922 — do NOT run `pnpm/npm install` as a side effect of opening the
  // dashboard. Package mutation + network access on a "view my project" action
  // is surprising and unwanted. @lydell/node-pty is an optionalDependency; if
  // it's absent the dashboard works fully except the interactive terminal,
  // which degrades with a clear message. The user installs it explicitly when
  // they want orchestration.
  console.log('[setup] Interactive terminal support (@lydell/node-pty) is not installed.');
  console.log('[setup] The dashboard runs fine without it; the in-browser terminal stays disabled.');
  console.log('[setup] To enable it, run:  pnpm add @lydell/node-pty');
  done();
}

// ── Auto-spawn orchestrator ───────────────────────────────────────
// #1037 — the orchestrator's port is derived from THIS dashboard's own final
// bound PORT (never a hardcoded constant), and the orchestrator runs its own
// free-port scan rather than exiting on the first conflict (see
// orchestrator.js's listen/retry block). We fork() (not spawn()) so the child
// gets an IPC channel: it reports back the port it actually bound once
// listening succeeds, or an error if its scan is exhausted. Until that
// message arrives, `orchPort` stays null and the dashboard advertises
// orchestration as disabled — it must never guess a port it did not spawn.
const ORCH_BIN = path.join(__dirname, 'orchestrator.js');
let _orchProc = null;

function spawnOrchestrator() {
  orchPort = null;
  try {
    _orchProc = fork(ORCH_BIN, [], {
      cwd: path.join(__dirname, '..'),
      env: {
        ...process.env,
        ORCH_TOKEN, RCODE_DIR, PROJECT_ROOT,
        DASH_PORT: String(PORT),
        // Respect an explicit user override; otherwise start the orchestrator's
        // own scan right after this dashboard's actual port.
        ORCH_PORT: process.env.ORCH_PORT || String(PORT + 1),
      },
      silent: true,
    });
    _orchProc.stdout.on('data', chunk => {
      const msg = chunk.toString().trim();
      if (msg) console.log('[orch]', msg);
    });
    _orchProc.stderr.on('data', chunk => {
      const msg = chunk.toString().trim();
      if (msg && !msg.includes('no stdin')) console.error('[orch]', msg);
    });
    _orchProc.on('message', msg => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'orch-ready' && Number.isInteger(msg.port)) {
        orchPort = msg.port;
        console.log(`[orch] orchestrator ready on http://127.0.0.1:${orchPort} (internal API only — browser stays on dashboard port ${PORT})`);
      } else if (msg.type === 'orch-error') {
        orchPort = null;
        console.log(`[orch] orchestrator failed to bind (${msg.reason}) — orchestration disabled for this dashboard.`);
      }
    });
    _orchProc.on('exit', (code, signal) => {
      _orchProc = null;
      orchPort = null; // never keep advertising a port nothing is listening on
      if (signal !== 'SIGTERM' && signal !== 'SIGINT') {
        if (code === 2) {
          // Port-conflict exit (scan exhausted) — don't loop. Dashboard stays functional.
          console.log(`[orch] orchestrator could not find a free port — not restarting. Set ORCH_PORT=<N> env var to use a different range. Dashboard is still functional.`);
          return;
        }
        console.log(`[orch] exited (${code}) — restarting in 3s…`);
        setTimeout(spawnOrchestrator, 3000);
      }
    });
    _orchProc.on('error', err => {
      console.error('[orch] spawn error:', err.message);
      _orchProc = null;
      orchPort = null;
    });
  } catch (err) {
    console.error('[orch] failed to start:', err.message);
    orchPort = null;
  }
}

// Graceful shutdown
function shutdown() {
  if (_orchProc) { try { _orchProc.kill('SIGTERM'); } catch {} }
  server.close(() => process.exit(0));
}
process.on('SIGTERM', shutdown);
process.on('SIGINT',  shutdown);
