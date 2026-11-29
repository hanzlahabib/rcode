'use strict';
// P0-07: DNS-rebinding defence, token needs same-origin proof, view-only by default,
// permission mode instead of --dangerously-skip-permissions, exit 0 is `reported`, never `done`.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DASH = path.join(ROOT, 'server', 'dashboard.js');
const ORCH = path.join(ROOT, 'server', 'orchestrator.js');
const { hostAllowed, sameOriginProof } = require('../server/lib/host-guard.js');
const { isViewOnly } = require('../server/lib/view-only.js');
const { permissionMode, claudeArgs } = require('../server/lib/permission-mode.js');

const port = () => 9000 + Math.floor(Math.random() * 900);
function req(p, opts, body) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: p, timeout: 10000, ...opts }, (res) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, body: d })); });
    r.on('error', reject); r.on('timeout', () => r.destroy(new Error('timeout'))); if (body) r.write(body); r.end();
  });
}
const project = (cfg) => { const r = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-dh-')); fs.mkdirSync(path.join(r, '.rcode')); if (cfg != null) fs.writeFileSync(path.join(r, '.rcode', 'config.yaml'), cfg); return r; };
const envWithout = (...keys) => { const e = { ...process.env }; for (const k of keys) delete e[k]; return e; };

// ---- pure units -------------------------------------------------------------
test('hostAllowed: loopback names only, and only on the expected ports', () => {
  const h = (host) => ({ headers: { host } });
  for (const ok of ['localhost:7717', '127.0.0.1:7717', 'LOCALHOST:7717', '[::1]:7717']) assert.strictEqual(hostAllowed(h(ok), [7717]), true, ok);
  for (const bad of ['evil.example:7717', 'localhost.evil.example:7717', '127.0.0.1.nip.io:7717', '192.168.1.5:7717', '', 'localhost:9999']) assert.strictEqual(hostAllowed(h(bad), [7717]), false, bad);
  assert.strictEqual(hostAllowed({ headers: {} }, [7717]), false, 'a missing Host header is refused');
});

test('sameOriginProof: needs a matching Origin/Referer or Sec-Fetch-Site: same-origin', () => {
  const r = (headers) => sameOriginProof({ headers }, [7717]);
  assert.strictEqual(r({ origin: 'http://localhost:7717' }), true);
  assert.strictEqual(r({ referer: 'http://127.0.0.1:7717/x' }), true);
  assert.strictEqual(r({ 'sec-fetch-site': 'same-origin' }), true);
  assert.strictEqual(r({}), false, 'no proof at all');
  assert.strictEqual(r({ origin: 'http://evil.example' }), false);
  assert.strictEqual(r({ origin: 'http://localhost:9999' }), false, 'wrong port');
  assert.strictEqual(r({ 'sec-fetch-site': 'cross-site' }), false);
  assert.strictEqual(r({ origin: 'not a url' }), false);
});

test('view-only is the DEFAULT; only an explicit false (config) or VIEW_ONLY=0 opts in to running', () => {
  const prev = process.env.VIEW_ONLY; delete process.env.VIEW_ONLY;
  try {
    assert.strictEqual(isViewOnly(project(null)), true, 'no config');
    assert.strictEqual(isViewOnly(project('mode: guided\n')), true, 'config without the key');
    assert.strictEqual(isViewOnly(project('dashboard:\n  view_only: false\n')), false, 'explicit opt-in');
    assert.strictEqual(isViewOnly(project('dashboard:\n  view_only: flase\n')), true, 'a typo stays view-only');
    assert.strictEqual(isViewOnly(project('dashboard:\n  view_only: true\n')), true);
    process.env.VIEW_ONLY = '0'; assert.strictEqual(isViewOnly(project(null)), false);
    process.env.VIEW_ONLY = '1'; assert.strictEqual(isViewOnly(project('dashboard:\n  view_only: false\n')), true, 'env force-on wins');
  } finally { if (prev === undefined) delete process.env.VIEW_ONLY; else process.env.VIEW_ONLY = prev; }
});

test('permission mode: acceptEdits by default, never bypass unless explicitly configured, typos fall back SAFE', () => {
  const noEnv = {};
  assert.strictEqual(permissionMode(project(null), noEnv), 'acceptEdits');
  assert.strictEqual(permissionMode(project('dashboard:\n  permission_mode: plan\n'), noEnv), 'plan');
  assert.strictEqual(permissionMode(project('dashboard:\n  permission_mode: bypassPermissions\n'), noEnv), 'bypassPermissions', 'explicit opt-in works');
  assert.strictEqual(permissionMode(project('dashboard:\n  permission_mode: bypasPermissions\n'), noEnv), 'acceptEdits', 'typo => safe default');
  assert.strictEqual(permissionMode(project('dashboard:\n  permission_mode: rm -rf\n'), noEnv), 'acceptEdits');
  assert.strictEqual(permissionMode(project(null), { ORCH_PERMISSION_MODE: 'plan' }), 'plan', 'env overrides');
});

test('claude argv carries --permission-mode and NEVER --dangerously-skip-permissions (even in bypass mode)', () => {
  for (const cfg of [null, 'dashboard:\n  permission_mode: bypassPermissions\n']) {
    const args = claudeArgs(project(cfg), 'sonnet', '/rcode-status', {});
    assert.ok(args.includes('--permission-mode'));
    assert.ok(!args.includes('--dangerously-skip-permissions'));
    assert.deepStrictEqual(args.slice(-2), ['--model', 'sonnet']);
  }
});

test('source check: no executable use of --dangerously-skip-permissions remains in server/*.js', () => {
  for (const f of ['orchestrator.js', 'dashboard.js']) {
    const code = fs.readFileSync(path.join(ROOT, 'server', f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    assert.ok(!/['"`]--dangerously-skip-permissions['"`]/.test(code), `${f} still passes the flag`);
  }
});

test('source check: the orchestrator maps exit 0 to reported, and the client-writable enum has no `done`', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server', 'orchestrator.js'), 'utf8');
  assert.match(src, /exitCode === 0 \? 'reported'/);
  assert.doesNotMatch(src, /exitCode === 0 \? 'done'/);
  const enumLine = src.split('\n').find((l) => l.startsWith('const TASK_STATUS_ENUM'));
  assert.ok(enumLine && !/'done'/.test(enumLine) && /'reported'/.test(enumLine), enumLine);
});

// ---- live servers ------------------------------------------------------------
// Ask the OS for a free port (no collisions with other test files running concurrently) and wait until the child is
// actually accepting connections, instead of a fixed sleep that races a loaded machine.
const freePort = () => new Promise((resolve, reject) => { const srv = net.createServer(); srv.on('error', reject); srv.listen(0, '127.0.0.1', () => { const { port: pp } = srv.address(); srv.close(() => resolve(pp)); }); });
async function waitListening(p, proc, ms = 15000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (proc.exitCode !== null) throw new Error(`orchestrator exited early (code ${proc.exitCode})`);
    const ok = await new Promise((resolve) => { const c = net.connect(p, '127.0.0.1', () => { c.destroy(); resolve(true); }); c.on('error', () => resolve(false)); });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`orchestrator did not listen on ${p} within ${ms} ms`);
}
async function withOrch(env, fn) {
  const p = await freePort(); const root = project(env.cfg ?? null);
  const proc = spawn(process.execPath, [ORCH], { env: { ...envWithout('VIEW_ONLY'), ORCH_TOKEN: 'tok', CLAUDE_BIN: 'true', ORCH_PORT: String(p), PROJECT_ROOT: root, DASH_PORT: '7717', ...env.vars }, stdio: 'ignore' });
  try { await waitListening(p, proc); return await fn(p, { 'x-project-root': fs.realpathSync(root) }); } finally { proc.kill('SIGKILL'); }
}
const auth = { authorization: 'Bearer tok' };

test('orchestrator: a rebound Host is refused even with a valid token; a loopback Host works', async () => {
  await withOrch({ vars: {} }, async (p, rootH) => {
    const bad = await req(p, { path: '/api/status', headers: { ...auth, ...rootH, host: `evil.example:${p}` } });
    assert.strictEqual(bad.status, 403);
    assert.match(bad.body, /Host/);
    const good = await req(p, { path: '/api/status', headers: { ...auth, ...rootH, host: `127.0.0.1:${p}` } });
    assert.strictEqual(good.status, 200, good.body);
  });
});

test('orchestrator: POST /api/run is refused by default (view-only) and only reaches validation after an explicit opt-in', async () => {
  const body = JSON.stringify({ storyId: '../x' });
  const h = (p, rootH) => ({ ...auth, ...rootH, host: `127.0.0.1:${p}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
  await withOrch({ vars: {} }, async (p, rh) => { const r = await req(p, { method: 'POST', path: '/api/run', headers: h(p, rh) }, body); assert.strictEqual(r.status, 403); assert.match(r.body, /view-only/); });
  await withOrch({ vars: { VIEW_ONLY: '0' } }, async (p, rh) => { const r = await req(p, { method: 'POST', path: '/api/run', headers: h(p, rh) }, body); assert.strictEqual(r.status, 400, 'opted in: reaches storyId validation'); });
  await withOrch({ cfg: 'dashboard:\n  view_only: false\n', vars: {} }, async (p, rh) => { const r = await req(p, { method: 'POST', path: '/api/run', headers: h(p, rh) }, body); assert.strictEqual(r.status, 400, 'config opt-in'); });
});

test('orchestrator: /api/task-status refuses `done` and accepts `reported`', async () => {
  const send = (p, rh, status) => { const b = JSON.stringify({ storyId: '1.1', status }); return req(p, { method: 'POST', path: '/api/task-status', headers: { ...auth, ...rh, host: `127.0.0.1:${p}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(b) } }, b); };
  await withOrch({ vars: { VIEW_ONLY: '0' } }, async (p, rh) => {
    const done = await send(p, rh, 'done'); assert.strictEqual(done.status, 400); assert.match(done.body, /derived from verification/);
    assert.strictEqual((await send(p, rh, 'reported')).status, 200);
  });
});

test('dashboard: rebound Host refused; /api/orch-token needs same-origin proof', async () => {
  const p = port();
  const proc = spawn(process.execPath, [DASH], { cwd: ROOT, env: { ...envWithout('VIEW_ONLY'), PORT: String(p) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('dashboard did not start')), 15000); proc.stdout.on('data', (b) => { if (String(b).includes('rcode Dashboard')) { clearTimeout(t); setTimeout(resolve, 150); } }); proc.on('exit', (c) => reject(new Error(`exited ${c}`))); });
    assert.strictEqual((await req(p, { path: '/health', headers: { host: `evil.example:${p}` } })).status, 403, 'rebound Host');
    assert.strictEqual((await req(p, { path: '/health', headers: { host: `localhost:${p}` } })).status, 200);
    assert.strictEqual((await req(p, { path: '/api/orch-token', headers: { host: `localhost:${p}` } })).status, 403, 'no Origin / Sec-Fetch-Site: no token');
    assert.strictEqual((await req(p, { path: '/api/orch-token', headers: { host: `localhost:${p}`, origin: 'http://evil.example' } })).status, 403);
    assert.strictEqual((await req(p, { path: '/api/orch-token', headers: { host: `localhost:${p}`, origin: `http://localhost:${p}` } })).status, 200);
    assert.strictEqual((await req(p, { path: '/api/orch-token', headers: { host: `localhost:${p}`, 'sec-fetch-site': 'same-origin' } })).status, 200);
  } finally { proc.kill('SIGKILL'); }
});

test('the view-only messages tell the user exactly how to opt in to running agents', () => {
  const dash = fs.readFileSync(path.join(ROOT, 'server', 'dashboard.js'), 'utf8');
  assert.match(dash, /dashboard\.view_only: false/);
  const client = fs.readFileSync(path.join(ROOT, 'server', 'lib', 'html', 'client', 'orchestrator.js'), 'utf8');
  assert.match(client, /dashboard\.view_only: false in \.rcode\/config\.yaml/);
  assert.doesNotMatch(client, /View-only mode — runs are disabled'/);
});

test('FIXLIST #18: live-mode banner discloses the second orchestrator port is not the browser URL', () => {
  const dash = fs.readFileSync(path.join(ROOT, 'server', 'dashboard.js'), 'utf8');
  assert.match(dash, /orchestrator NOT started/);
  assert.match(dash, /SECOND local process/);
  assert.match(dash, /separate port \(not the URL above\)/);
  assert.match(dash, /internal API only — browser stays on dashboard port/);
  assert.match(dash, /if \(viewOnly\) return/);
});

// ---- read-only execution policy (directive §12) -------------------------------------------------------------------
const { handleApiExecPolicy } = require('../server/lib/api.js');
const DispatchLib = require('../rcode/bin/lib/dispatch.cjs');
function policyOf(root) { let body; handleApiExecPolicy({}, { writeHead: () => {}, end: (b) => { body = JSON.parse(b); } }, root, ROOT); return body; }

test('exec-policy: view-only by default, tells the user exactly how to opt in, no active dispatch', () => {
  const prev = process.env.VIEW_ONLY; delete process.env.VIEW_ONLY;
  try {
    const p = policyOf(project(null));
    assert.strictEqual(p.view_only, true); assert.strictEqual(p.permission_mode, 'acceptEdits'); assert.strictEqual(p.bypass_permissions, false);
    assert.match(p.how_to_enable, /dashboard\.view_only: false/); assert.strictEqual(p.dispatch.active, false);
    assert.match(p.policy.writes, /GET\/HEAD only/);
  } finally { if (prev !== undefined) process.env.VIEW_ONLY = prev; }
});

test('exec-policy: opted-in project, explicit bypass is flagged, and the active dispatch shows its agent budget', () => {
  const prev = process.env.VIEW_ONLY; delete process.env.VIEW_ONLY;
  try {
    const root = project('dashboard:\n  view_only: false\n  permission_mode: bypassPermissions\n');
    DispatchLib.start(root, { prompt: 'rename foo to bar in src/util/format.ts' });
    const p = policyOf(root);
    assert.strictEqual(p.view_only, false); assert.strictEqual(p.how_to_enable, null);
    assert.strictEqual(p.bypass_permissions, true);
    assert.strictEqual(p.dispatch.active, true); assert.strictEqual(p.dispatch.level, 'L1'); assert.strictEqual(p.dispatch.max_spawns, 1); assert.strictEqual(p.dispatch.spawn_count, 0);
  } finally { if (prev !== undefined) process.env.VIEW_ONLY = prev; }
});

test('exec-policy: the live dashboard serves the endpoint and the new client module, and still refuses every write method', async () => {
  const p = port();
  const proc = spawn(process.execPath, [DASH], { cwd: ROOT, env: { ...envWithout('VIEW_ONLY'), PORT: String(p) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('dashboard did not start')), 15000); proc.stdout.on('data', (b) => { if (String(b).includes('rcode Dashboard')) { clearTimeout(t); setTimeout(resolve, 150); } }); proc.on('exit', (c) => reject(new Error(`exited ${c}`))); });
    const host = { host: `localhost:${p}` };
    const pol = await req(p, { path: '/api/exec-policy', headers: host });
    assert.strictEqual(pol.status, 200); assert.strictEqual(JSON.parse(pol.body).view_only, true);
    const js = await req(p, { path: '/js/components/ExecPolicyCard.js', headers: host });
    assert.strictEqual(js.status, 200); assert.match(js.body, /api\/exec-policy/);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.strictEqual((await req(p, { method, path: '/api/exec-policy', headers: host })).status, 405, method);
    assert.strictEqual((await req(p, { path: '/api/exec-policy', headers: { host: `evil.example:${p}` } })).status, 403, 'rebound Host refused here too');
  } finally { proc.kill('SIGKILL'); }
});

test('the policy card has no buttons and calls no write endpoint (opt-in is a config edit, not an endpoint)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server', 'lib', 'html', 'client', 'components', 'ExecPolicyCard.js'), 'utf8');
  const code = src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  assert.doesNotMatch(code, /<button|method:\s*['"](?:POST|PUT|DELETE|PATCH)/i);
});
