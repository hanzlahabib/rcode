/** Upgrading a project from rcode, the name orva had before version 5. */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { upgradeFromRcode } = require('../cli/lib/upgrade-from-rcode.cjs');
const { makeTempDir, cleanup } = require('./helpers.cjs');

function project(t, files) {
  const dir = makeTempDir('orva-upgrade-');
  t.after(() => cleanup(dir));
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
  return { dir, read: (f) => fs.readFileSync(path.join(dir, f), 'utf8'), has: (f) => fs.existsSync(path.join(dir, f)) };
}

test('state and memory win over the seeded files, originals and the seed are kept', (t) => {
  const p = project(t, {
    '.rcode/config.yaml': 'project_name: shop\nrcode_source_path: /x\n',
    '.rcode/state.json': '{"phase":4}',
    '.rcode/memory/project/stack.md': 'mine',
    '.rcode/bin/rcode-tools.cjs': 'old tool',
    '.orva/state.json': '{"seeded":true}',
    '.orva/memory/project/stack.md': 'template',
  });
  const { state, backupDir } = upgradeFromRcode(p.dir);
  assert.deepEqual(state.sort(), ['config.yaml', 'memory', 'state.json']);
  assert.equal(p.read('.orva/state.json'), '{"phase":4}');
  assert.equal(p.read('.orva/memory/project/stack.md'), 'mine');
  assert.match(p.read('.orva/config.yaml'), /^orva_source_path: \/x$/m);
  assert.ok(!p.has('.orva/bin/rcode-tools.cjs'));
  assert.equal(p.read('.rcode/state.json'), '{"phase":4}');
  assert.equal(fs.readFileSync(path.join(backupDir, '.orva/state.json'), 'utf8'), '{"seeded":true}');
});

test('a second run never overwrites newer orva state', (t) => {
  const p = project(t, { '.rcode/state.json': 'old', '.orva/state.json': 'seed' });
  upgradeFromRcode(p.dir);
  fs.writeFileSync(path.join(p.dir, '.orva/state.json'), 'new work');
  assert.deepEqual(upgradeFromRcode(p.dir).state, []);
  assert.equal(p.read('.orva/state.json'), 'new work');
});

test('an rcode file is retired only when its orva replacement exists, and is backed up', (t) => {
  const p = project(t, {
    '.claude/skills/rcode-do/SKILL.md': 'old', '.claude/skills/orva-do/SKILL.md': 'new',
    '.claude/agents/rcode-planner.md': 'old', '.claude/agents/orva-planner.md': 'new',
    '.claude/commands/rcode-custom.md': 'the user wrote this',
    '.claude/agents/rcode-planner.local.md': 'override', '.claude/agents/orva-planner.local.md': 'x',
  });
  const { retired, backupDir } = upgradeFromRcode(p.dir);
  assert.equal(retired, 2);
  assert.ok(!p.has('.claude/skills/rcode-do'));
  assert.ok(p.has('.claude/commands/rcode-custom.md'));
  assert.ok(p.has('.claude/agents/rcode-planner.local.md'));
  assert.equal(fs.readFileSync(path.join(backupDir, '.claude/skills/rcode-do/SKILL.md'), 'utf8'), 'old');
});

test('old managed blocks go only when the orva block is there, and user text survives', (t) => {
  const block = (n) => `<!-- ===== ${n}-managed rule block (npx) ===== -->\nrules\n<!-- ===== end ${n}-managed rule block ===== -->\n`;
  const p = project(t, {
    'CLAUDE.md': `# Mine\n\n${block('rcode')}\n${block('orva')}`,
    'AGENTS.md': `# Mine\n\n${block('rcode')}`,
  });
  assert.deepEqual(upgradeFromRcode(p.dir).blocks, ['CLAUDE.md']);
  assert.match(p.read('CLAUDE.md'), /^# Mine\n/);
  assert.doesNotMatch(p.read('CLAUDE.md'), /rcode/);
  assert.match(p.read('CLAUDE.md'), /orva-managed/);
  assert.match(p.read('AGENTS.md'), /rcode-managed/);
});

test('only rcode hooks leave settings.json, and only once orva hooks are installed', (t) => {
  const hook = (command) => ({ hooks: [{ type: 'command', command }] });
  const settings = { permissions: { deny: ['x'] }, hooks: { PreToolUse: [hook('node .rcode/bin/rcode-hooks.cjs a'), hook('mine.sh')], Stop: [hook('node .rcode/bin/rcode-hooks.cjs b')] } };
  const p = project(t, { '.claude/settings.json': JSON.stringify(settings) });
  assert.deepEqual(upgradeFromRcode(p.dir).blocks, []);
  settings.hooks.PreToolUse.push(hook('node .orva/bin/orva-hooks.cjs a'));
  fs.writeFileSync(path.join(p.dir, '.claude/settings.json'), JSON.stringify(settings));
  upgradeFromRcode(p.dir);
  const after = JSON.parse(p.read('.claude/settings.json'));
  assert.deepEqual(after.permissions, { deny: ['x'] });
  assert.deepEqual(after.hooks, { PreToolUse: [hook('mine.sh'), hook('node .orva/bin/orva-hooks.cjs a')] });
});

test('skills the user switched off stay off under the orva name', (t) => {
  const p = project(t, { '.claude/settings.json': JSON.stringify({ model: 'x', skillOverrides: { 'rcode-seo-audit': 'off', 'rcode-do': 'on', 'orva-do': 'off', mine: 'off' } }) });
  assert.equal(upgradeFromRcode(p.dir).overrides, 1);
  assert.deepEqual(JSON.parse(p.read('.claude/settings.json')), {
    model: 'x', skillOverrides: { 'rcode-seo-audit': 'off', 'rcode-do': 'on', 'orva-do': 'off', mine: 'off', 'orva-seo-audit': 'off' },
  });
  assert.equal(upgradeFromRcode(p.dir).overrides, 0);
});

test('a global install retires the rcode twins too', (t) => {
  const p = project(t, { '.claude/agents/rcode-planner.md': 'old', '.rcode/state.json': '{"phase":4}' });
  const cli = path.join(__dirname, '..', 'cli', 'index.js');
  const run = spawnSync(process.execPath, [cli, 'install', '--global', '--yes', '--no-prompt', '--profile', 'minimal'], {
    cwd: p.dir, env: { ...process.env, HOME: p.dir, USERPROFILE: p.dir }, encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  assert.ok(p.has('.claude/agents/orva-planner.md'));
  assert.ok(!p.has('.claude/agents/rcode-planner.md'));
  assert.equal(p.read('.orva/state.json'), '{"phase":4}');
});
