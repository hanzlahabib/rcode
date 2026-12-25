'use strict';
/**
 * FIXLIST #10 — brownfield / --here uses real in-place install, not config.json stub.
 */
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeTempDir, cleanup } = require('./helpers.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');
const INSTALL_JS = path.join(REPO_ROOT, 'cli', 'install.js');
const BROWNFIELD_STEP = path.join(
  REPO_ROOT,
  'rcode/skills/actions/4-implementation/rcode-scaffold-project/steps/step-03-brownfield.md',
);
const WORKFLOW = path.join(
  REPO_ROOT,
  'rcode/skills/actions/4-implementation/rcode-scaffold-project/workflow.md',
);

const FAKE_HOME = makeTempDir('rcode-fakehome-scaffold-');
after(() => cleanup(FAKE_HOME));

function hasInstallDeps() {
  try {
    require.resolve('picocolors', { paths: [REPO_ROOT] });
    return true;
  } catch {
    return false;
  }
}

test('scaffold brownfield step documents real install.js --target --yes', () => {
  const body = fs.readFileSync(BROWNFIELD_STEP, 'utf8');
  assert.match(body, /install\.js/);
  assert.match(body, /--target/);
  assert.match(body, /--yes/);
  assert.match(body, /config\.yaml/);
  assert.match(body, /not\*\* invent a solo.*config\.json/s);
});

test('scaffold skill has workflow.md so command find succeeds', () => {
  assert.ok(fs.existsSync(WORKFLOW), 'workflow.md must exist for scaffold-project.md find');
});

test('in-place install into non-empty dir preserves user files and seeds .rcode', (t) => {
  if (!hasInstallDeps()) {
    t.skip('node_modules missing (picocolors) — run pnpm install to enable');
    return;
  }
  const dir = makeTempDir('rcode-scaffold-here-');
  t.after(() => cleanup(dir));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'README.md'), '# Existing App\n');
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log("hi")\n');

  const r = spawnSync('node', [INSTALL_JS, '--target', dir, '--no-update-check', '--yes'], {
    encoding: 'utf8',
    env: { ...process.env, HOME: FAKE_HOME, USERPROFILE: FAKE_HOME },
  });
  assert.strictEqual(r.status, 0, `install failed: ${r.stderr}\n${r.stdout}`);

  assert.ok(fs.existsSync(path.join(dir, '.rcode', 'config.yaml')));
  assert.ok(fs.existsSync(path.join(dir, '.rcode', 'state.json')));
  assert.strictEqual(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), '# Existing App\n');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'app.js'), 'utf8'), 'console.log("hi")\n');
  const roadmap = fs.readFileSync(path.join(dir, '.planning', 'ROADMAP.md'), 'utf8');
  assert.match(roadmap, /<!-- INSTALL STUB/);
});
