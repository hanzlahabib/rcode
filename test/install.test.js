import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { packageFiles } from '../cli/lib/layout.js';
import { backupOf, exists, files, read, sandbox, write } from './helpers.js';

const SKILL = '.claude/skills/nzm-do/SKILL.md';
const expected = (...ides) => [...packageFiles(ides).keys(), '.nzm/install.json'].sort();

test('install writes exactly the packaged files, and uninstall leaves nothing', (t) => {
  const { home, project, nzm } = sandbox(t);
  assert.equal(nzm('install').code, 0);
  assert.deepEqual(files(home), expected('claude'));
  assert.deepEqual(files(project), []);
  assert.equal(nzm('doctor').code, 0);

  assert.equal(nzm('uninstall').code, 0);
  assert.deepEqual(files(home), []);
  assert.equal(exists(home, '.nzm'), false);
  assert.match(nzm('uninstall').out, /Nothing to remove/);
});

test('--project installs into the current directory only', (t) => {
  const { home, project, nzm } = sandbox(t);
  assert.equal(nzm('install', '--project').code, 0);
  assert.deepEqual(files(project), expected('claude'));
  assert.deepEqual(files(home), []);
  assert.equal(nzm('doctor').code, 0);
});

test('the chosen IDEs are remembered, and dropping one removes its files', (t) => {
  const { home, nzm } = sandbox(t);
  nzm('install', '--ide', 'claude,codex');
  nzm('install');
  assert.deepEqual(files(home), expected('claude', 'codex'));
  nzm('install', '--ide', 'claude');
  assert.deepEqual(files(home), expected('claude'));
});

test('--dry-run changes nothing', (t) => {
  const { home, nzm } = sandbox(t);
  assert.match(nzm('install', '--dry-run').out, /Nothing was changed/);
  assert.deepEqual(files(home), []);
  nzm('install');
  const before = files(home);
  nzm('uninstall', '--dry-run');
  assert.deepEqual(files(home), before);
});

test('files dropped by a later release are removed on install', (t) => {
  const { home, nzm } = sandbox(t);
  nzm('install');
  const manifest = JSON.parse(read(home, '.nzm/install.json'));
  const old = '.claude/skills/nzm-gone/SKILL.md';
  write(home, old, read(home, SKILL));
  manifest.files[old] = manifest.files[SKILL];
  write(home, '.nzm/install.json', JSON.stringify(manifest));
  nzm('install');
  assert.deepEqual(files(home), expected('claude'));
});

test('edited files are backed up, by install and by uninstall', (t) => {
  const { home, nzm } = sandbox(t);
  nzm('install');
  write(home, SKILL, 'my edit');
  assert.match(nzm('doctor').out, /edited: .*nzm-do/);
  nzm('install');
  assert.notEqual(read(home, SKILL), 'my edit');
  assert.equal(backupOf(home, SKILL), 'my edit');

  const agent = '.claude/agents/nzm-planner.md';
  write(home, agent, 'my agent');
  nzm('uninstall');
  assert.deepEqual(files(home), []);
  assert.equal(backupOf(home, agent), 'my agent');
});

test('a user file that is in the way is backed up, not lost', (t) => {
  const { home, nzm } = sandbox(t);
  const research = '.claude/skills/nzm-research/SKILL.md';
  write(home, research, 'mine');
  nzm('install');
  assert.equal(backupOf(home, research), 'mine');
});

test('install refuses to write through a symlinked skill', { skip: process.platform === 'win32' }, (t) => {
  const { home, nzm } = sandbox(t);
  write(home, 'elsewhere/SKILL.md', 'shared');
  fs.mkdirSync(path.join(home, '.claude/skills'), { recursive: true });
  fs.symlinkSync(path.join(home, 'elsewhere'), path.join(home, '.claude/skills/nzm-do'));
  const result = nzm('install');
  assert.equal(result.code, 1);
  assert.match(result.out, /is a symlink/);
  assert.equal(read(home, 'elsewhere/SKILL.md'), 'shared');
  assert.equal(exists(home, '.nzm/install.json'), false);
});

test('doctor reports missing files and skills turned off in settings', (t) => {
  const { home, nzm } = sandbox(t);
  assert.equal(nzm('doctor').code, 1);
  nzm('install');
  fs.rmSync(path.join(home, SKILL));
  write(home, '.claude/settings.json', JSON.stringify({ skillOverrides: { 'nzm-review': 'off' } }));
  const { code, out } = nzm('doctor');
  assert.equal(code, 1);
  assert.match(out, /1 files missing/);
  assert.match(out, /nzm-review is turned off/);
});

test('a forged manifest cannot reach files outside the managed paths', (t) => {
  const { home, project, nzm } = sandbox(t);
  write(home, 'secret', 'keep');
  write(project, 'src/app.js', 'keep');
  write(project, '.nzm/install.json', JSON.stringify({
    version: '5.0.0',
    ides: ['claude'],
    files: { '../home/secret': 'x', 'src/app.js': 'x', '.claude/skills/nzm-a/../../../../home/secret': 'x' },
  }));
  nzm('uninstall', '--project');
  assert.equal(read(home, 'secret'), 'keep');
  assert.equal(read(project, 'src/app.js'), 'keep');

  write(project, '.nzm/install.json', '{');
  const { code, out } = nzm('install', '--project');
  assert.equal(code, 1);
  assert.match(out, /is damaged/);
});

test('doctor --project checks the project, even when the home install is fine', (t) => {
  const { nzm } = sandbox(t);
  nzm('install');
  const missing = nzm('doctor', '--project');
  assert.equal(missing.code, 1);
  assert.match(missing.out, /not installed: run npx nizamify install --project/);
  nzm('install', '--project');
  const found = nzm('doctor', '--project');
  assert.equal(found.code, 0);
  assert.doesNotMatch(found.out, /Home:/);
});

test('uninstall and doctor refuse --ide instead of ignoring it', (t) => {
  const { home, nzm } = sandbox(t);
  nzm('install', '--ide', 'claude,codex');
  for (const command of ['uninstall', 'doctor']) {
    const result = nzm(command, '--ide', 'codex');
    assert.equal(result.code, 1, command);
    assert.match(result.out, /takes no --ide/);
  }
  assert.deepEqual(files(home), expected('claude', 'codex'));
});

test('an IDE named twice is recorded once', (t) => {
  const { home, nzm } = sandbox(t);
  nzm('install', '--ide', 'claude,claude');
  assert.deepEqual(JSON.parse(read(home, '.nzm/install.json')).ides, ['claude']);
});

test('bad input fails with a clear message', (t) => {
  const { home, nzm } = sandbox(t);
  for (const [args, message] of [
    [['council'], /Unknown command: council/],
    [['install', '--ide', 'vim'], /Unknown IDE: vim/],
    [['install', 'extra'], /Unexpected argument "extra"/],
    [['doctor', '--project', '.'], /Unexpected argument "\."\. Run/],
    [['install', '--purge'], /--purge/],
  ]) {
    const result = nzm(...args);
    assert.equal(result.code, 1, args.join(' '));
    assert.match(result.out, message);
  }
  assert.deepEqual(files(home), []);
});

test('Codex skills go to .agents/skills, in a project too, beside the skills already there', (t) => {
  const { project, nzm } = sandbox(t);
  write(project, '.agents/skills/mine/SKILL.md', 'own');
  const result = nzm('install', '--project', '--ide', 'codex');
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /\$nzm-do in Codex/);
  assert.equal(exists(project, '.agents/skills/nzm-do/SKILL.md'), true);
  assert.equal(exists(project, '.codex'), false);
  assert.equal(nzm('doctor', '--project').code, 0);
  assert.equal(nzm('uninstall', '--project').code, 0);
  assert.deepEqual(files(project), ['.agents/skills/mine/SKILL.md']);
});
