import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { packageFiles, VERSION } from '../cli/lib/layout.js';
import { sha256 } from '../cli/lib/files.js';
import { backupOf, exists, files, read, ROOT, sandbox, write } from './helpers.js';

const posixOnly = { skip: process.platform === 'win32' };
const SKILL = '.claude/skills/nzm-do/SKILL.md';
const BLOCK = '<!-- ===== rcode-managed rule block (x) ===== -->\nold\n<!-- ===== end rcode-managed rule block ===== -->\n';

function link(base, rel, target) {
  const file = path.join(base, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.symlinkSync(target, file);
}

/** A manifest with the real hashes, which anyone can compute from the published package. */
const forgedManifest = () => JSON.stringify({
  version: VERSION,
  ides: ['claude'],
  files: Object.fromEntries([...packageFiles(['claude'])].map(([rel, data]) => [rel, sha256(data)])),
});

test('a project cannot use links in .nzm to overwrite files elsewhere', posixOnly, (t) => {
  for (const [rel, target] of [
    ['.nzm/backup/.gitignore', 'notes.json'], ['.nzm/backup', '.'], ['.nzm/install.json', 'notes.json'],
    ['.nzm/install.json', 'new.json'], ['.nzm', '.'],
  ]) {
    const { home, project, nzm } = sandbox(t);
    write(home, 'notes.json', '{"files":[]}');
    write(home, '.gitignore', 'mine');
    write(project, '.rcode/.welcome-shown', 'old');
    link(project, rel, path.join(home, target));
    for (const command of ['install', 'uninstall']) {
      const { code, out } = nzm(command, '--project');
      assert.equal(code, 1, `${command} with ${rel}`);
      assert.match(out, /is a symlink/);
    }
    assert.deepEqual(files(home), ['.gitignore', 'notes.json']);
    assert.equal(read(home, 'notes.json'), '{"files":[]}');
    assert.equal(read(home, '.gitignore'), 'mine');
  }
});

test('a project cannot use links to remove or move files elsewhere', posixOnly, (t) => {
  for (const rel of ['.claude', '.claude/skills', '.claude/skills/nzm-do']) {
    const { home, project, nzm } = sandbox(t);
    nzm('install');
    const before = files(home);
    link(project, rel, path.join(home, rel));
    write(project, '.nzm/install.json', forgedManifest());
    nzm('uninstall', '--project');
    assert.deepEqual(files(home), before, rel);
  }

  const { home, project, nzm } = sandbox(t);
  write(home, 'other/bin/rcode-tools.cjs', 'x');
  write(home, 'other/CLAUDE.md', BLOCK);
  link(project, '.rcode', path.join(home, 'other'));
  link(project, 'CLAUDE.md', path.join(home, 'other/CLAUDE.md'));
  assert.equal(nzm('install', '--project').code, 0);
  assert.equal(read(home, 'other/bin/rcode-tools.cjs'), 'x');
  assert.equal(read(home, 'other/CLAUDE.md'), BLOCK);
});

test('install refuses a project whose .claude leads out of it', posixOnly, (t) => {
  const { home, project, nzm } = sandbox(t);
  fs.mkdirSync(path.join(home, '.claude'));
  link(project, '.claude', path.join(home, '.claude'));
  const { code, out } = nzm('install', '--project');
  assert.equal(code, 1);
  assert.match(out, /leaves/);
  assert.deepEqual(files(home), []);
});

test('a home .claude kept in a dotfiles directory works', posixOnly, (t) => {
  const { home, nzm } = sandbox(t);
  write(home, 'dotfiles/CLAUDE.md', `mine\n\n${BLOCK}`);
  link(home, '.claude', path.join(home, 'dotfiles'));
  link(home, 'CLAUDE.md', path.join(home, 'dotfiles/CLAUDE.md'));
  assert.equal(nzm('install').code, 0);
  assert.ok(exists(home, 'dotfiles/skills/nzm-do/SKILL.md'));
  assert.equal(read(home, 'dotfiles/CLAUDE.md'), 'mine\n');
  assert.ok(fs.lstatSync(path.join(home, 'CLAUDE.md')).isSymbolicLink());
  assert.equal(nzm('uninstall').code, 0);
  assert.equal(exists(home, 'dotfiles/skills/nzm-do'), false);
  assert.equal(read(home, 'dotfiles/CLAUDE.md'), 'mine\n');
});

test('uninstall leaves the target of a linked skill alone', posixOnly, (t) => {
  const { home, nzm } = sandbox(t);
  nzm('install');
  fs.renameSync(path.join(home, '.claude/skills/nzm-do'), path.join(home, 'dev'));
  link(home, '.claude/skills/nzm-do', path.join(home, 'dev'));
  assert.equal(nzm('uninstall').code, 0);
  assert.ok(exists(home, 'dev/SKILL.md'));
});

test('AGENTS.md linked to CLAUDE.md does not stop the install', posixOnly, (t) => {
  for (const content of [BLOCK, `mine\n\n${BLOCK}`]) {
    const { project, nzm } = sandbox(t);
    write(project, 'CLAUDE.md', content);
    link(project, 'AGENTS.md', 'CLAUDE.md');
    assert.equal(nzm('install', '--project').code, 0);
    assert.equal(nzm('doctor').code, 0);
    assert.equal(backupOf(project, 'CLAUDE.md'), content);
  }
});

test('something in the way stops the install before any change', (t) => {
  for (const blocker of [`${SKILL}/mine.md`, '.claude/skills/nzm-do']) {
    const { home, nzm } = sandbox(t);
    write(home, blocker, 'mine');
    write(home, '.claude/commands/rcode-council.md', 'old');
    const before = files(home);
    assert.equal(nzm('install').code, 1);
    assert.deepEqual(files(home), before);
  }
});

test('update ignores the npm settings of the current directory', posixOnly, (t) => {
  const { home, project } = sandbox(t);
  write(home, 'bin/npx', `#!/bin/sh\npwd > "${home}/cwd"\nshift 2\nexec "${process.execPath}" "${ROOT}/cli/index.js" "$@"\n`);
  fs.chmodSync(path.join(home, 'bin/npx'), 0o755);
  const result = spawnSync(process.execPath, [path.join(ROOT, 'cli/index.js'), 'update', '--project'], {
    cwd: project,
    env: { ...process.env, HOME: home, PATH: `${home}/bin:${process.env.PATH}` },
  });
  assert.equal(result.status, 0);
  assert.equal(read(home, 'cwd').trim(), home);
  assert.ok(exists(project, SKILL));
  assert.equal(exists(home, SKILL), false);
});

test('user text around old blocks survives', (t) => {
  const { project, nzm } = sandbox(t);
  write(project, 'CLAUDE.md',
    `Never touch <!-- ===== rcode-managed rule block.\n<!-- ===== rcode-managed rule block (cut off)\nmy rule\n\n${BLOCK}    indented code\n`);
  write(project, 'AGENTS.md', '# Team\n\n## rcode Review Agents (installed)\n\nmine\n\n---\n\n## Rihal Code Agents (installed)\n\nold\n\nState directory: `.rihal/` — phases\n\nmy own note\n');
  write(project, '.gitignore',
    '# ===== rcode-managed gitignore block =====\n# note\n.rcode/skills/\n.rcode/custom/*.user.md\n.planning/debug/\n.env\n# ===== end rcode-managed gitignore block =====\n');
  write(project, '.git/hooks/post-commit',
    '#!/bin/sh\n# rcode — memory bank freshness check\n# Installed by: rcode context --install-hook\nif x; then\n  if y; then\n    z\n  fi\nfi\n./deploy.sh\n');
  nzm('uninstall', '--project');
  assert.equal(read(project, 'CLAUDE.md'),
    'Never touch <!-- ===== rcode-managed rule block.\n<!-- ===== rcode-managed rule block (cut off)\nmy rule\n\n    indented code\n');
  assert.equal(read(project, 'AGENTS.md'), '# Team\n\n## rcode Review Agents (installed)\n\nmine\n\nmy own note\n');
  assert.equal(read(project, '.gitignore'), '\n.rcode/custom/*.user.md\n.planning/debug/\n.env\n');
  assert.equal(read(project, '.git/hooks/post-commit'), '#!/bin/sh\n./deploy.sh\n');
});

test('an old post-commit hook with nothing else in it is removed', (t) => {
  const { project, nzm } = sandbox(t);
  write(project, '.git/hooks/post-commit',
    '#!/bin/sh\n# rcode — memory bank freshness check\n# Installed by: rcode context --install-hook\nif x; then\n  y\nfi\n');
  nzm('uninstall', '--project');
  assert.equal(exists(project, '.git/hooks/post-commit'), false);
});

test('encodings, line endings and file modes are kept', (t) => {
  const { project, nzm } = sandbox(t);
  const latin1 = Buffer.from(`caf\xe9\n\n${BLOCK}`, 'latin1');
  write(project, 'CLAUDE.md', latin1);
  write(project, 'AGENTS.md', `é one\n\n${BLOCK}two\n`.replaceAll('\n', '\r\n'));
  write(project, '.claude/settings.json', `\uFEFF${JSON.stringify({
    x: 1, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node .rcode/bin/rcode-hooks.cjs stop' }] }] },
  })}`);
  const hook = '.git/hooks/pre-commit';
  write(project, hook, '#!/bin/sh\nnpm test\n\n# ===== rcode-managed pre-commit block =====\nx\n# ===== end rcode pre-commit block =====\n');
  fs.chmodSync(path.join(project, hook), 0o755);
  nzm('install', '--project');

  assert.deepEqual(fs.readFileSync(path.join(project, 'CLAUDE.md')), latin1);
  assert.match(nzm('doctor').out, /CLAUDE\.md still has content from an older version/);
  assert.equal(read(project, 'AGENTS.md'), 'é one\r\n\r\ntwo\r\n');
  assert.deepEqual(JSON.parse(read(project, '.claude/settings.json').slice(1)), { x: 1 });
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(project, hook)).mode & 0o777, 0o755);
  assert.equal(files(project).some((rel) => rel.endsWith('.nzm-tmp')), false);
});

test('removing a git hook block never joins or drops the lines around it', (t) => {
  const block = '# ===== rcode-managed pre-commit block =====\nx\n# ===== end rcode pre-commit block =====\n';
  for (const [before, after] of [
    [`#!/bin/sh\nnpm test\n${block}exit $?\n`, '#!/bin/sh\nnpm test\nexit $?\n'],
    [`#!/bin/sh\n${block}./check.sh || exit 1\n`, '#!/bin/sh\n./check.sh || exit 1\n'],
    ['#!/usr/bin/env bash\n', '#!/usr/bin/env bash\n'],
  ]) {
    const { project, nzm } = sandbox(t);
    write(project, '.git/hooks/pre-commit', before);
    nzm('uninstall', '--project');
    assert.equal(read(project, '.git/hooks/pre-commit'), after);
  }
});

test('blocks are found after a byte order mark and with mixed line endings', (t) => {
  const { project, nzm } = sandbox(t);
  write(project, 'CLAUDE.md', `\uFEFF${BLOCK}mine\n`);
  write(project, 'AGENTS.md', `mine\n${BLOCK.replaceAll('\n', '\r\n')}more\n`);
  nzm('uninstall', '--project');
  assert.equal(read(project, 'CLAUDE.md'), '\uFEFFmine\n');
  assert.equal(read(project, 'AGENTS.md'), 'mine\n\nmore\n');
});

test('odd files do not crash doctor or uninstall', (t) => {
  const { project, nzm } = sandbox(t);
  write(project, '.claude', 'a file');
  assert.match(nzm('doctor').out, /1 problem\(s\) found/);
  assert.equal(nzm('uninstall', '--project').code, 0);
  const result = nzm('install', '--project');
  assert.equal(result.code, 1);
  assert.match(result.out, /is a file/);
  assert.equal(read(project, '.claude'), 'a file');
});

test('doctor does not read devices a project links to', posixOnly, (t) => {
  const { project, nzm } = sandbox(t);
  for (const rel of ['CLAUDE.md', '.nzm/install.json', '.claude/settings.json']) link(project, rel, '/dev/zero');
  assert.match(nzm('doctor').out, /1 problem\(s\) found/);
});

test('a home .nzm that is a link works, and a user file ending in .nzm-tmp is kept', posixOnly, (t) => {
  const { home, nzm } = sandbox(t);
  fs.mkdirSync(path.join(home, 'dot'));
  link(home, '.nzm', path.join(home, 'dot'));
  write(home, 'CLAUDE.md', `mine\n\n${BLOCK}`);
  write(home, 'CLAUDE.md.nzm-tmp', 'mine');
  assert.equal(nzm('install').code, 0);
  assert.ok(exists(home, 'dot/install.json'));
  assert.equal(read(home, 'CLAUDE.md.nzm-tmp'), 'mine');
});

test('a directory without write access stops the install before any change', {
  skip: process.platform === 'win32' || process.getuid() === 0,
}, (t) => {
  const { home, nzm } = sandbox(t);
  const skills = path.join(home, '.claude/skills');
  fs.mkdirSync(skills, { recursive: true });
  write(home, '.rcode/.welcome-shown', 'old');
  fs.chmodSync(skills, 0o555);
  const { code } = nzm('install');
  fs.chmodSync(skills, 0o755);
  assert.equal(code, 1);
  assert.ok(exists(home, '.rcode/.welcome-shown'));
});

const HOOK_SETTINGS = JSON.stringify({ env: { KEY: 's' }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'rcode-hooks.cjs' }] }] } });

/** Runs a project install that is killed just before or after its first call to `fs[name]`. */
function killedInstall({ home, project }, name, when) {
  const kill = "process.kill(process.pid, 'SIGKILL');";
  const patched = when === 'before' ? `() => { ${kill} }` : `(...args) => { real(...args); ${kill} }`;
  const preload = `import fs from 'node:fs'; const real = fs.${name}; fs.${name} = ${patched};`;
  const result = spawnSync(process.execPath, [
    `--import=data:text/javascript,${encodeURIComponent(preload)}`, path.join(ROOT, 'cli/index.js'), 'install', '--project',
  ], { cwd: project, env: { ...process.env, HOME: home } });
  assert.equal(result.signal, 'SIGKILL');
}

test('an interrupted write leaves no copy that more users can read', posixOnly, (t) => {
  const box = sandbox(t);
  write(box.project, 'CLAUDE.md', `secret\n\n${BLOCK}`);
  fs.chmodSync(path.join(box.project, 'CLAUDE.md'), 0o600);
  killedInstall(box, 'chmodSync', 'before');
  const temps = files(box.project).filter((rel) => rel.endsWith('.nzm-tmp'));
  assert.equal(temps.length, 1);
  assert.equal(fs.statSync(path.join(box.project, temps[0])).mode & 0o077, 0);
});

test('a backup is ignored by git even when the run is interrupted', posixOnly, (t) => {
  const box = sandbox(t);
  write(box.project, '.claude/settings.local.json', HOOK_SETTINGS);
  killedInstall(box, 'copyFileSync', 'after');
  assert.equal(read(box.project, '.nzm/backup/.gitignore'), '*\n');
});

test('backups are private to their owner', posixOnly, (t) => {
  const { home, nzm } = sandbox(t);
  write(home, '.claude/settings.json', HOOK_SETTINGS);
  assert.equal(nzm('install').code, 0);
  const backups = path.join(home, '.nzm/backup');
  const run = fs.readdirSync(backups).find((name) => name !== '.gitignore');
  assert.equal(fs.statSync(path.join(backups, run)).mode & 0o077, 0);
});

test('a blocked manifest or backup directory stops the install before any change', (t) => {
  for (const blocker of ['.nzm', '.nzm/backup', '.nzm/install.json/mine']) {
    const { home, nzm } = sandbox(t);
    write(home, blocker, 'mine');
    write(home, '.claude/commands/rcode-council.md', 'old');
    const before = files(home);
    const { code, out } = nzm('install');
    assert.equal(code, 1, blocker);
    assert.match(out, /Remove or rename it/);
    assert.deepEqual(files(home), before, blocker);
  }
});

test('dropping an IDE keeps the files its skills directory shares with another', posixOnly, (t) => {
  const { home, nzm } = sandbox(t);
  fs.mkdirSync(path.join(home, '.claude/skills'), { recursive: true });
  link(home, '.agents/skills', path.join(home, '.claude/skills'));
  assert.equal(nzm('install', '--ide', 'claude,codex').code, 0);
  assert.equal(nzm('install', '--ide', 'claude').code, 0);
  assert.ok(exists(home, SKILL));
  assert.equal(nzm('doctor').code, 0);
});
