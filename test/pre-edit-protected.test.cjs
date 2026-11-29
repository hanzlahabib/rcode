'use strict';
// P2-02: the pre-edit hook BLOCKS protected paths (exit 2) and leaves ordinary edits alone.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOOK = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-hooks.cjs');
function project(cfg) {
  const r = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-pe-')));
  fs.mkdirSync(path.join(r, '.rcode', 'evidence', 'r1'), { recursive: true }); fs.mkdirSync(path.join(r, 'src'));
  if (cfg) fs.writeFileSync(path.join(r, '.rcode', 'config.yaml'), cfg);
  return r;
}
const run = (root, toolInput) => spawnSync(process.execPath, [HOOK, 'pre-edit'], { cwd: root, input: JSON.stringify({ tool_input: toolInput }), encoding: 'utf8' });

for (const p of ['.rcode/evidence/r1/x.json', '.rcode/runs/r1/events.jsonl', '.rcode/approvals/push.json', '.rcode/gates.approved', '.git/hooks/pre-push', '.claude/settings.json', '.env', 'apps/web/.env.local']) {
  test(`P2-02-C01: Edit/Write of ${p} is blocked`, () => {
    const root = project();
    const r = run(root, { file_path: path.join(root, p) });
    assert.strictEqual(r.status, 2, r.stderr);
    assert.match(r.stderr, /BLOCKED by rcode pre-edit/);
  });
}

test('relative paths and the notebook_path field are covered too', () => {
  const root = project();
  assert.strictEqual(run(root, { file_path: '.rcode/evidence/r1/x.json' }).status, 2);
  assert.strictEqual(run(root, { notebook_path: path.join(root, '.env') }).status, 2);
});

test('ordinary edits are unaffected (exit 0), including rcode config and state', () => {
  const root = project();
  for (const p of ['src/app.ts', 'README.md', '.rcode/config.yaml', '.rcode/state.json', '.rcode/gates.json', 'environment.md']) {
    assert.strictEqual(run(root, { file_path: path.join(root, p) }).status, 0, p);
  }
});

test('P4-06: Edit/Write under .rcode/memory/ is blocked with the memory CLI hint', () => {
  const root = project();
  fs.mkdirSync(path.join(root, '.rcode', 'memory', 'project'), { recursive: true });
  const r = run(root, { file_path: path.join(root, '.rcode', 'memory', 'project', 'stack.md') });
  assert.strictEqual(r.status, 2, r.stderr);
  assert.match(r.stderr, /BLOCKED by rcode pre-edit/);
  assert.match(r.stderr, /memory write/);
});

test('P2-02-C03: a symlink pointing into the evidence dir is blocked', () => {
  const root = project();
  fs.symlinkSync(path.join(root, '.rcode', 'evidence'), path.join(root, 'src', 'innocent'));
  assert.strictEqual(run(root, { file_path: path.join(root, 'src', 'innocent', 'r1', 'forged.json') }).status, 2);
});

test('rollback: hooks.pre_edit.protect_paths: off disables the block (explicit, config-only)', () => {
  const root = project('hooks:\n  pre_edit:\n    protect_paths: off\n');
  assert.strictEqual(run(root, { file_path: path.join(root, '.rcode', 'evidence', 'r1', 'x.json') }).status, 0);
});

test('the hook template registers the blocking hook for every edit tool', () => {
  for (const f of ['rcode/templates/settings-hooks.json', '.rcode/templates/settings-hooks.json']) {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
    const m = j.hooks.PreToolUse.find((b) => b.hooks.some((h) => /pre-edit/.test(h.command)));
    for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) assert.ok(m.matcher.split('|').includes(tool), `${f}: ${tool}`);
  }
});

test('honest limit: this guards the edit TOOLS only; it does not claim to stop a Bash write', () => {
  const src = fs.readFileSync(HOOK, 'utf8');
  assert.match(src, /through the edit tools/);
});
