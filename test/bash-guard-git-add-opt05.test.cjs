'use strict';
// OPT-05: git add -A|. is OFF by default; ON when hooks.bash_guard.block_git_add_all: true.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { analyze } = require('../rcode/bin/lib/bash-policy.cjs');

const HOOK = path.resolve(__dirname, '../rcode/bin/rcode-hooks.cjs');

test('policy: git add -A|. allowed by default, blocked when blockGitAddAll', () => {
  for (const cmd of ['git add -A', 'git add --all', 'git add .', 'git add -u']) {
    assert.strictEqual(analyze(cmd).some((f) => f.kind === 'git-add-all'), false, cmd);
    assert.ok(analyze(cmd, { blockGitAddAll: true }).some((f) => f.kind === 'git-add-all'), cmd);
  }
  assert.strictEqual(analyze('git add src/a.js', { blockGitAddAll: true }).length, 0);
});

test('bash-guard hook: block_git_add_all config opts in', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-opt05-'));
  fs.mkdirSync(path.join(root, '.rcode'), { recursive: true });
  fs.writeFileSync(path.join(root, '.rcode', 'config.yaml'), 'hooks:\n  bash_guard:\n    block_git_add_all: true\n');
  const run = (command) => spawnSync(process.execPath, [HOOK, 'bash-guard'], {
    cwd: root, encoding: 'utf8', input: JSON.stringify({ tool_input: { command } }),
  }).status;
  assert.strictEqual(run('git add -A'), 2);
  assert.strictEqual(run('git add src/x.js'), 0);
});
