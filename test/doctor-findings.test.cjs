'use strict';
// M3: doctor findings are ranked, evidence-backed, read-only, and honest about unknowns.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { analyze } = require('../cli/lib/doctor-findings.cjs');
const { measureTokens } = require('../cli/lib/doctor-tokens.cjs');
const PKG = path.join(__dirname, '..');

function env() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-doc-')));
  const home = path.join(root, 'home'); const proj = path.join(root, 'proj');
  fs.mkdirSync(home); fs.mkdirSync(proj);
  return { root, home, proj };
}
const w = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const skill = (dir, name) => w(path.join(dir, '.claude', 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${'d'.repeat(200)}\n---\nbody\n`);

function run(e) {
  const prev = process.env.HOME; process.env.HOME = e.home;
  try { const m = measureTokens(e.proj); return { m, r: analyze(e.proj, m, { packageRoot: PKG }) }; } finally { process.env.HOME = prev; }
}
function snapshot(dir) {
  const out = [];
  (function walk(d) { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, x.name); if (x.isDirectory()) walk(f); else out.push(`${f}:${fs.statSync(f).mtimeMs}`); } })(dir);
  return out.sort().join('\n');
}

test('installed rcode without registered safety hooks is a HIGH finding, ranked first', () => {
  const e = env();
  for (let i = 0; i < 3; i++) skill(e.home, `rcode-skill${i}`);
  const { r } = run(e);
  const f = r.findings[0];
  assert.strictEqual(f.id, 'safety-hooks-not-registered');
  assert.strictEqual(f.severity, 'high');
  assert.ok(f.remedy && f.evidence.length);
});

test('registered safety hooks clear the finding', () => {
  const e = env();
  skill(e.home, 'rcode-a');
  w(path.join(e.home, '.claude', 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ command: 'node .rcode/bin/rcode-hooks.cjs bash-guard' }, { command: 'node .rcode/bin/rcode-hooks.cjs pre-edit' }] }] } }));
  assert.ok(!run(e).r.findings.some((f) => f.id === 'safety-hooks-not-registered'));
});

test('a project whose .claude is a symlink to the global one is counted once, no duplicate finding', () => {
  const e = env();
  skill(e.home, 'rcode-a');
  fs.symlinkSync(path.join(e.home, '.claude'), path.join(e.proj, '.claude'));
  const { r } = run(e);
  assert.ok(r.excluded.some((x) => /counted once/.test(x)));
  assert.ok(!r.findings.some((f) => f.id === 'duplicate-loaded-skills'));
});

test('the same skill loaded from two distinct scopes is a duplicate-loaded finding', () => {
  const e = env();
  skill(e.home, 'rcode-a'); skill(e.proj, 'rcode-a');
  const f = run(e).r.findings.find((x) => x.id === 'duplicate-loaded-skills');
  assert.ok(f); assert.match(f.title, /BOTH/);
});

test('large state.json recommends state brief with exact evidence', () => {
  const e = env();
  w(path.join(e.proj, '.rcode', 'state.json'), JSON.stringify({ pad: 'x'.repeat(60000) }));
  const f = run(e).r.findings.find((x) => x.id === 'large-state-json');
  assert.ok(f); assert.match(f.remedy, /state brief/); assert.ok(f.tokens_est > 10000);
});

test('missing telemetry is reported as unknown, never zero', () => {
  const e = env();
  const { r } = run(e);
  assert.ok(r.unknown.some((u) => /provider_token_usage/.test(u) && /unknown/.test(u)));
  assert.ok(r.unknown.some((u) => /not observable/.test(u)));
});

test('MCP: only server NAMES surface; a secret in the config never appears', () => {
  const e = env();
  const servers = {}; for (let i = 0; i < 10; i++) servers[`srv${i}`] = { url: 'https://x', headers: { Authorization: 'Bearer SUPERSECRET-TOKEN-123' } };
  w(path.join(e.home, '.claude.json'), JSON.stringify({ mcpServers: servers }));
  const { r } = run(e);
  const f = r.findings.find((x) => x.id === 'many-mcp-servers');
  assert.ok(f);
  assert.ok(!JSON.stringify(r).includes('SUPERSECRET'));
  assert.match(f.remedy, /per project/i);
});

test('doctor findings never write anything (read-only)', () => {
  const e = env();
  skill(e.home, 'rcode-a'); w(path.join(e.proj, '.rcode', 'state.json'), '{}');
  const before = snapshot(e.root);
  run(e);
  assert.strictEqual(snapshot(e.root), before);
});

test('schema is versioned and findings are sorted by severity', () => {
  const e = env();
  for (let i = 0; i < 3; i++) skill(e.home, `rcode-s${i}`);
  w(path.join(e.proj, '.rcode', 'state.json'), JSON.stringify({ pad: 'x'.repeat(60000) }));
  const { r } = run(e);
  assert.strictEqual(r.schema_version, 1);
  const rank = { high: 0, medium: 1, low: 2, info: 3 };
  const sev = r.findings.map((f) => rank[f.severity]);
  assert.deepStrictEqual(sev, [...sev].sort((a, b) => a - b));
});
