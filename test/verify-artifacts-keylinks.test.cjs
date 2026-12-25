'use strict';
// P2-04: verify artifacts / key-links check what can be proven and never pass the rest.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const V = require('../rcode/bin/lib/verify.cjs');
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

function proj(frontmatter, files = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-vf-'));
  fs.mkdirSync(path.join(root, '.rcode'));
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), body); }
  fs.writeFileSync(path.join(root, 'SPRINT.md'), `---\nphase: 1\nmust_haves:\n${frontmatter}\n---\nbody\n`);
  return root;
}
const REAL = 'export function a() {\n  return 1;\n}\nexport const b = 2;\n';

test('artifacts: existing substantive file passes; missing and stub are distinguished', () => {
  const root = proj('  artifacts: ["src/ok.ts", "src/missing.ts", "src/stub.ts"]', { 'src/ok.ts': REAL, 'src/stub.ts': 'throw new NotImplementedError()\n' });
  const r = V.cmdArtifacts(root, 'SPRINT.md');
  const by = Object.fromEntries(r.artifacts.map((a) => [a.path, a.status]));
  assert.deepStrictEqual(by, { 'src/ok.ts': 'verified', 'src/missing.ts': 'missing', 'src/stub.ts': 'stub' });
  assert.strictEqual(r.all_passed, false);
  assert.strictEqual(r.passed, 1);
});

test('artifacts: entries with no file path are UNCHECKED, never passed', () => {
  const root = proj('  artifacts: ["Message model in the database"]');
  const r = V.cmdArtifacts(root, 'SPRINT.md');
  assert.strictEqual(r.artifacts[0].status, 'unchecked');
  assert.strictEqual(r.all_passed, false);
  assert.strictEqual(r.unchecked, 1);
});

test('artifacts: block-list form and path traversal are handled', () => {
  const root = proj('  artifacts:\n    - src/ok.ts\n    - ../../etc/passwd.txt', { 'src/ok.ts': REAL });
  const r = V.cmdArtifacts(root, 'SPRINT.md');
  assert.strictEqual(r.artifacts[0].status, 'verified');
  assert.strictEqual(r.artifacts[1].status, 'failed');
});

test('no artifacts declared -> all_passed is false (nothing was verified)', () => {
  assert.strictEqual(V.cmdArtifacts(proj('  truths: ["x"]'), 'SPRINT.md').all_passed, false);
});

test('key-links: source that references its target is wired; one that does not is not', () => {
  const root = proj('  key_links: ["src/ui.ts -> src/api.ts", "src/ui.ts -> src/other.ts", "the form calls the handler"]',
    { 'src/ui.ts': "import { a } from './api';\n", 'src/api.ts': REAL, 'src/other.ts': REAL });
  const r = V.cmdKeyLinks(root, 'SPRINT.md');
  assert.deepStrictEqual(r.links.map((l) => l.status), ['wired', 'not_wired', 'unchecked']);
  assert.strictEqual(r.all_verified, false);
  assert.strictEqual(r.unchecked, 1);
});

test('CLI: both subcommands return JSON and exit 0 (the verdict is in the JSON)', () => {
  const root = proj('  artifacts: ["src/ok.ts"]\n  key_links: ["src/ok.ts -> src/ok.ts"]', { 'src/ok.ts': REAL });
  for (const sub of ['artifacts', 'key-links']) {
    const r = spawnSync(process.execPath, [TOOLS, 'verify', sub, 'SPRINT.md'], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(JSON.parse(r.stdout).total === 1);
  }
});
