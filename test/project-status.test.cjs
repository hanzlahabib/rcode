'use strict';
/**
 * FIXLIST #7 — project-status classifies install stubs vs real projects.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

function rootWith(opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rcode-proj-status-'));
  if (opts.config !== false) {
    fs.mkdirSync(path.join(root, '.rcode'), { recursive: true });
    fs.writeFileSync(path.join(root, '.rcode', 'config.yaml'), 'mode: yolo\n');
  }
  if (opts.state) {
    fs.mkdirSync(path.join(root, '.rcode'), { recursive: true });
    fs.writeFileSync(path.join(root, '.rcode', 'state.json'), JSON.stringify(opts.state));
  }
  if (opts.requirements) {
    fs.mkdirSync(path.join(root, '.planning'), { recursive: true });
    fs.writeFileSync(path.join(root, '.planning', 'REQUIREMENTS.md'), '# reqs\n');
  }
  return root;
}

function status(root) {
  const r = spawnSync(process.execPath, [TOOLS, 'project-status'], {
    env: { ...process.env, RCODE_PROJECT_ROOT: root },
    encoding: 'utf8',
  });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('project-status: uninstalled when no config.yaml', () => {
  const root = rootWith({ config: false });
  assert.strictEqual(status(root).status, 'uninstalled');
});

test('project-status: stub when _seeded_stub and no real signals', () => {
  const root = rootWith({
    state: {
      schema_version: 2,
      _seeded_stub: true,
      project: null,
      phases: [{ number: 1, name: 'Setup & Scaffolding', status: 'planned' }],
    },
  });
  assert.strictEqual(status(root).status, 'stub');
});

test('project-status: real when REQUIREMENTS.md exists', () => {
  const root = rootWith({
    state: {
      schema_version: 2,
      _seeded_stub: true,
      project: null,
      phases: [{ number: 1, name: 'Setup & Scaffolding', status: 'planned' }],
    },
    requirements: true,
  });
  assert.strictEqual(status(root).status, 'real');
});
