import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { packageFiles } from '../cli/lib/layout.js';
import { backupOf, exists, files, read, sandbox, write } from './helpers.js';

const SKILL = '.claude/skills/orva-do/SKILL.md';
const expected = (...ides) => [...packageFiles(ides).keys(), '.orva/install.json'].sort();

test('install writes exactly the packaged files, and uninstall leaves nothing', (t) => {
  const { home, project, orva } = sandbox(t);
  assert.equal(orva('install').code, 0);
  assert.deepEqual(files(home), expected('claude'));
  assert.deepEqual(files(project), []);
  assert.equal(orva('doctor').code, 0);

  assert.equal(orva('uninstall').code, 0);
  assert.deepEqual(files(home), []);
  assert.equal(exists(home, '.orva'), false);
  assert.match(orva('uninstall').out, /Nothing to remove/);
});

test('--project installs into the current directory only', (t) => {
  const { home, project, orva } = sandbox(t);
  assert.equal(orva('install', '--project').code, 0);
  assert.deepEqual(files(project), expected('claude'));
  assert.deepEqual(files(home), []);
  assert.equal(orva('doctor').code, 0);
});

test('the chosen IDEs are remembered, and dropping one removes its files', (t) => {
  const { home, orva } = sandbox(t);
  orva('install', '--ide', 'claude,codex');
  orva('install');
  assert.deepEqual(files(home), expected('claude', 'codex'));
  orva('install', '--ide', 'claude');
  assert.deepEqual(files(home), expected('claude'));
});

test('--dry-run changes nothing', (t) => {
  const { home, orva } = sandbox(t);
  assert.match(orva('install', '--dry-run').out, /Nothing was changed/);
  assert.deepEqual(files(home), []);
  orva('install');
  const before = files(home);
  orva('uninstall', '--dry-run');
  assert.deepEqual(files(home), before);
});

test('files dropped by a later release are removed on install', (t) => {
  const { home, orva } = sandbox(t);
  orva('install');
  const manifest = JSON.parse(read(home, '.orva/install.json'));
  const old = '.claude/skills/orva-gone/SKILL.md';
  write(home, old, read(home, SKILL));
  manifest.files[old] = manifest.files[SKILL];
  write(home, '.orva/install.json', JSON.stringify(manifest));
  orva('install');
  assert.deepEqual(files(home), expected('claude'));
});

test('edited files are backed up, by install and by uninstall', (t) => {
  const { home, orva } = sandbox(t);
  orva('install');
  write(home, SKILL, 'my edit');
  assert.match(orva('doctor').out, /edited: .*orva-do/);
  orva('install');
  assert.notEqual(read(home, SKILL), 'my edit');
  assert.equal(backupOf(home, SKILL), 'my edit');

  const agent = '.claude/agents/orva-planner.md';
  write(home, agent, 'my agent');
  orva('uninstall');
  assert.deepEqual(files(home), []);
  assert.equal(backupOf(home, agent), 'my agent');
});

test('a user file that is in the way is backed up, not lost', (t) => {
  const { home, orva } = sandbox(t);
  const research = '.claude/skills/orva-research/SKILL.md';
  write(home, research, 'mine');
  orva('install');
  assert.equal(backupOf(home, research), 'mine');
});

test('install refuses to write through a symlinked skill', { skip: process.platform === 'win32' }, (t) => {
  const { home, orva } = sandbox(t);
  write(home, 'elsewhere/SKILL.md', 'shared');
  fs.mkdirSync(path.join(home, '.claude/skills'), { recursive: true });
  fs.symlinkSync(path.join(home, 'elsewhere'), path.join(home, '.claude/skills/orva-do'));
  const result = orva('install');
  assert.equal(result.code, 1);
  assert.match(result.out, /is a symlink/);
  assert.equal(read(home, 'elsewhere/SKILL.md'), 'shared');
  assert.equal(exists(home, '.orva/install.json'), false);
});

test('doctor reports missing files and skills turned off in settings', (t) => {
  const { home, orva } = sandbox(t);
  assert.equal(orva('doctor').code, 1);
  orva('install');
  fs.rmSync(path.join(home, SKILL));
  write(home, '.claude/settings.json', JSON.stringify({ skillOverrides: { 'orva-review': 'off' } }));
  const { code, out } = orva('doctor');
  assert.equal(code, 1);
  assert.match(out, /1 files missing/);
  assert.match(out, /orva-review is turned off/);
});

test('a forged manifest cannot reach files outside the managed paths', (t) => {
  const { home, project, orva } = sandbox(t);
  write(home, 'secret', 'keep');
  write(project, 'src/app.js', 'keep');
  write(project, '.orva/install.json', JSON.stringify({
    version: '5.0.0',
    ides: ['claude'],
    files: { '../home/secret': 'x', 'src/app.js': 'x', '.claude/skills/orva-a/../../../../home/secret': 'x' },
  }));
  orva('uninstall', '--project');
  assert.equal(read(home, 'secret'), 'keep');
  assert.equal(read(project, 'src/app.js'), 'keep');

  write(project, '.orva/install.json', '{');
  const { code, out } = orva('install', '--project');
  assert.equal(code, 1);
  assert.match(out, /is damaged/);
});

test('doctor --project checks the project, even when the home install is fine', (t) => {
  const { orva } = sandbox(t);
  orva('install');
  const missing = orva('doctor', '--project');
  assert.equal(missing.code, 1);
  assert.match(missing.out, /not installed: run npx orva install --project/);
  orva('install', '--project');
  const found = orva('doctor', '--project');
  assert.equal(found.code, 0);
  assert.doesNotMatch(found.out, /Home:/);
});

test('uninstall and doctor refuse --ide instead of ignoring it', (t) => {
  const { home, orva } = sandbox(t);
  orva('install', '--ide', 'claude,codex');
  for (const command of ['uninstall', 'doctor']) {
    const result = orva(command, '--ide', 'codex');
    assert.equal(result.code, 1, command);
    assert.match(result.out, /takes no --ide/);
  }
  assert.deepEqual(files(home), expected('claude', 'codex'));
});

test('an IDE named twice is recorded once', (t) => {
  const { home, orva } = sandbox(t);
  orva('install', '--ide', 'claude,claude');
  assert.deepEqual(JSON.parse(read(home, '.orva/install.json')).ides, ['claude']);
});

test('bad input fails with a clear message', (t) => {
  const { home, orva } = sandbox(t);
  for (const [args, message] of [
    [['council'], /Unknown command: council/],
    [['install', '--ide', 'vim'], /Unknown IDE: vim/],
    [['install', 'extra'], /Unexpected argument "extra"/],
    [['doctor', '--project', '.'], /Unexpected argument "\."\. Run/],
    [['install', '--purge'], /--purge/],
  ]) {
    const result = orva(...args);
    assert.equal(result.code, 1, args.join(' '));
    assert.match(result.out, message);
  }
  assert.deepEqual(files(home), []);
});

test('Codex skills go to .agents/skills, in a project too, beside the skills already there', (t) => {
  const { project, orva } = sandbox(t);
  write(project, '.agents/skills/mine/SKILL.md', 'own');
  const result = orva('install', '--project', '--ide', 'codex');
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /\$orva-do in Codex/);
  assert.equal(exists(project, '.agents/skills/orva-do/SKILL.md'), true);
  assert.equal(exists(project, '.codex'), false);
  assert.equal(orva('doctor', '--project').code, 0);
  assert.equal(orva('uninstall', '--project').code, 0);
  assert.deepEqual(files(project), ['.agents/skills/mine/SKILL.md']);
});
