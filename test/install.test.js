import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { packageFiles } from '../cli/lib/layout.js';
import { backupOf, exists, files, read, sandbox, write } from './helpers.js';

const SKILL = '.claude/skills/rcode-do/SKILL.md';
const expected = (...ides) => [...packageFiles(ides).keys(), '.rcode/install.json'].sort();

test('install writes exactly the packaged files, and uninstall leaves nothing', (t) => {
  const { home, project, rcode } = sandbox(t);
  assert.equal(rcode('install').code, 0);
  assert.deepEqual(files(home), expected('claude'));
  assert.deepEqual(files(project), []);
  assert.equal(rcode('doctor').code, 0);

  assert.equal(rcode('uninstall').code, 0);
  assert.deepEqual(files(home), []);
  assert.equal(exists(home, '.rcode'), false);
  assert.match(rcode('uninstall').out, /Nothing to remove/);
});

test('--project installs into the current directory only', (t) => {
  const { home, project, rcode } = sandbox(t);
  assert.equal(rcode('install', '--project').code, 0);
  assert.deepEqual(files(project), expected('claude'));
  assert.deepEqual(files(home), []);
  assert.equal(rcode('doctor').code, 0);
});

test('the chosen IDEs are remembered, and dropping one removes its files', (t) => {
  const { home, rcode } = sandbox(t);
  rcode('install', '--ide', 'claude,codex');
  rcode('install');
  assert.deepEqual(files(home), expected('claude', 'codex'));
  rcode('install', '--ide', 'claude');
  assert.deepEqual(files(home), expected('claude'));
});

test('--dry-run changes nothing', (t) => {
  const { home, rcode } = sandbox(t);
  assert.match(rcode('install', '--dry-run').out, /Nothing was changed/);
  assert.deepEqual(files(home), []);
  rcode('install');
  const before = files(home);
  rcode('uninstall', '--dry-run');
  assert.deepEqual(files(home), before);
});

test('files dropped by a later release are removed on install', (t) => {
  const { home, rcode } = sandbox(t);
  rcode('install');
  const manifest = JSON.parse(read(home, '.rcode/install.json'));
  const old = '.claude/skills/rcode-gone/SKILL.md';
  write(home, old, read(home, SKILL));
  manifest.files[old] = manifest.files[SKILL];
  write(home, '.rcode/install.json', JSON.stringify(manifest));
  rcode('install');
  assert.deepEqual(files(home), expected('claude'));
});

test('edited files are backed up, by install and by uninstall', (t) => {
  const { home, rcode } = sandbox(t);
  rcode('install');
  write(home, SKILL, 'my edit');
  assert.match(rcode('doctor').out, /edited: .*rcode-do/);
  rcode('install');
  assert.notEqual(read(home, SKILL), 'my edit');
  assert.equal(backupOf(home, SKILL), 'my edit');

  const agent = '.claude/agents/rcode-planner.md';
  write(home, agent, 'my agent');
  rcode('uninstall');
  assert.deepEqual(files(home), []);
  assert.equal(backupOf(home, agent), 'my agent');
});

test('a user file that is in the way is backed up, not lost', (t) => {
  const { home, rcode } = sandbox(t);
  const research = '.claude/skills/rcode-research/SKILL.md';
  write(home, research, 'mine');
  rcode('install');
  assert.equal(backupOf(home, research), 'mine');
});

test('install refuses to write through a symlinked skill', { skip: process.platform === 'win32' }, (t) => {
  const { home, rcode } = sandbox(t);
  write(home, 'elsewhere/SKILL.md', 'shared');
  fs.mkdirSync(path.join(home, '.claude/skills'), { recursive: true });
  fs.symlinkSync(path.join(home, 'elsewhere'), path.join(home, '.claude/skills/rcode-do'));
  const result = rcode('install');
  assert.equal(result.code, 1);
  assert.match(result.out, /is a symlink/);
  assert.equal(read(home, 'elsewhere/SKILL.md'), 'shared');
  assert.equal(exists(home, '.rcode/install.json'), false);
});

test('doctor reports missing files and skills turned off in settings', (t) => {
  const { home, rcode } = sandbox(t);
  assert.equal(rcode('doctor').code, 1);
  rcode('install');
  fs.rmSync(path.join(home, SKILL));
  write(home, '.claude/settings.json', JSON.stringify({ skillOverrides: { 'rcode-review': 'off' } }));
  const { code, out } = rcode('doctor');
  assert.equal(code, 1);
  assert.match(out, /1 files missing/);
  assert.match(out, /rcode-review is turned off/);
});

test('a forged manifest cannot reach files outside the managed paths', (t) => {
  const { home, project, rcode } = sandbox(t);
  write(home, 'secret', 'keep');
  write(project, 'src/app.js', 'keep');
  write(project, '.rcode/install.json', JSON.stringify({
    version: '5.0.0',
    ides: ['claude'],
    files: { '../home/secret': 'x', 'src/app.js': 'x', '.claude/skills/rcode-a/../../../../home/secret': 'x' },
  }));
  rcode('uninstall', '--project');
  assert.equal(read(home, 'secret'), 'keep');
  assert.equal(read(project, 'src/app.js'), 'keep');

  write(project, '.rcode/install.json', '{');
  const { code, out } = rcode('install', '--project');
  assert.equal(code, 1);
  assert.match(out, /is damaged/);
});

test('bad input fails with a clear message', (t) => {
  const { home, rcode } = sandbox(t);
  for (const [args, message] of [
    [['council'], /Unknown command: council/],
    [['install', '--ide', 'vim'], /Unknown IDE: vim/],
    [['install', '--project', '--ide', 'codex'], /home directory only/],
    [['install', 'extra'], /Unexpected argument/],
    [['install', '--purge'], /--purge/],
  ]) {
    const result = rcode(...args);
    assert.equal(result.code, 1, args.join(' '));
    assert.match(result.out, message);
  }
  assert.deepEqual(files(home), []);
});
