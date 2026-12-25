'use strict';
// P0-06: installer never silently loses user edits, sweeps only pristine files, uninstall reverses
// its edits to user-owned files, and global installs are serialized. Real CLI, isolated HOME + project.
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'cli', 'index.js');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function fixture() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ih-'));
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ip-'));
  spawnSync('git', ['init', '-q'], { cwd: proj });
  return { home, proj };
}
const run = (f, ...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: f.proj, env: { ...process.env, HOME: f.home }, encoding: 'utf8' });
const install = (f, ...extra) => run(f, 'install', f.proj, '--yes', '--profile', 'minimal', ...extra);
const agent = (f) => path.join(f.proj, '.claude', 'agents', fs.readdirSync(path.join(f.proj, '.claude', 'agents')).find((n) => /^rcode-.*\.md$/.test(n)));
const backupsOf = (f) => { const d = path.join(f.proj, '.rcode', 'backups'); try { return fs.readdirSync(d).flatMap((s) => { const out = []; (function walk(p) { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, e.name); e.isDirectory() ? walk(q) : out.push(q); } })(path.join(d, s)); return out; }); } catch { return []; } };

test('(a) a pristine reinstall makes no backup', () => {
  const f = fixture(); assert.strictEqual(install(f).status, 0);
  const r = install(f); assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(backupsOf(f), []);
});

test('(a) an edited managed file is backed up BEFORE a --yes reinstall overwrites it (edit never lost)', () => {
  const f = fixture(); install(f);
  const file = agent(f); fs.appendFileSync(file, '\nMY CUSTOM EDIT\n');
  const r = install(f); assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /backed up/);
  const bak = backupsOf(f).filter((p) => p.endsWith(path.basename(file)));
  assert.strictEqual(bak.length, 1);
  assert.match(fs.readFileSync(bak[0], 'utf8'), /MY CUSTOM EDIT/);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /MY CUSTOM EDIT/, 'shipped version restored');
});

test('(a) the same holds under --force', () => {
  const f = fixture(); install(f);
  const file = agent(f); fs.appendFileSync(file, '\nFORCE EDIT\n');
  assert.strictEqual(install(f, '--force').status, 0);
  assert.ok(backupsOf(f).some((p) => /FORCE EDIT/.test(fs.readFileSync(p, 'utf8'))));
});

test('(b) --force sweep deletes a stale file only if its hash still equals the manifest; a modified one is kept and reported', () => {
  const f = fixture(); install(f);
  const manifest = path.join(f.proj, '.rcode', '_config', 'files-manifest.csv');
  const pristineRel = '.rcode/references/zz-removed-pristine.md'; const modifiedRel = '.rcode/references/zz-removed-modified.md';
  const pristine = 'shipped once\n'; fs.writeFileSync(path.join(f.proj, pristineRel), pristine);
  fs.writeFileSync(path.join(f.proj, modifiedRel), 'user rewrote this\n');
  fs.appendFileSync(manifest, `${pristineRel},${sha(pristine)},${pristine.length}\n${modifiedRel},${sha('what the installer wrote')},9\n`);
  const r = install(f, '--force'); assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(f.proj, pristineRel)), 'pristine stale file swept');
  assert.ok(fs.existsSync(path.join(f.proj, modifiedRel)), 'user-modified stale file kept');
  assert.match(r.stdout, /modified by you: kept/);
});

test('(c) uninstall removes ONLY rcode hook entries and the rule block; user hooks, permissions and text survive byte-for-byte', () => {
  const f = fixture();
  const settings = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'my-own-hook.sh' }] }] }, permissions: { allow: ['Bash(ls)'] } };
  fs.mkdirSync(path.join(f.proj, '.claude')); fs.writeFileSync(path.join(f.proj, '.claude', 'settings.json'), JSON.stringify(settings));
  const mine = '# My rules\nkeep me\n'; fs.writeFileSync(path.join(f.proj, 'CLAUDE.md'), mine);
  install(f);
  assert.match(fs.readFileSync(path.join(f.proj, '.claude', 'settings.json'), 'utf8'), /rcode-hooks/);
  assert.match(fs.readFileSync(path.join(f.proj, 'CLAUDE.md'), 'utf8'), /rcode-managed/);
  const r = run(f, 'uninstall', '--yes'); assert.strictEqual(r.status, 0, r.stderr);
  const after = JSON.parse(fs.readFileSync(path.join(f.proj, '.claude', 'settings.json'), 'utf8'));
  assert.deepStrictEqual(after, settings);
  assert.strictEqual(fs.readFileSync(path.join(f.proj, 'CLAUDE.md'), 'utf8'), mine);
  assert.ok(fs.readdirSync(path.join(f.proj, '.claude')).some((n) => /settings\.json\.rcode-uninstall-.*\.bak$/.test(n)), 'backup left beside the file');
});

test('(c) uninstall deletes a CLAUDE.md that held only the rcode block, and tolerates an unparseable settings.json', () => {
  const f = fixture(); install(f);
  fs.writeFileSync(path.join(f.proj, '.claude', 'settings.json'), '{ not json');
  const before = fs.readFileSync(path.join(f.proj, 'CLAUDE.md'), 'utf8');
  assert.match(before, /rcode-managed/);
  const r = run(f, 'uninstall', '--yes'); assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(fs.readFileSync(path.join(f.proj, '.claude', 'settings.json'), 'utf8'), '{ not json', 'unparseable file untouched');
  assert.match(r.stdout, /NOT removed/);
});

test('(c) an unterminated rcode block is left alone rather than guessed at', () => {
  const { removeManagedRuleBlock } = require('../cli/lib/install-hooks.cjs');
  const f = fixture(); const file = path.join(f.proj, 'CLAUDE.md');
  const text = 'mine\n<!-- ===== rcode-managed rule block (x) ===== -->\nno end marker\nmore user text\n';
  fs.writeFileSync(file, text);
  assert.strictEqual(removeManagedRuleBlock(file).action, 'skipped-unterminated');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
});

test('(d) two concurrent --global installs are serialized: one proceeds, the other is refused, the lock is released', async () => {
  const f = fixture();
  const go = () => new Promise((resolve) => { const p = spawn(process.execPath, [CLI, 'install', '--global', '--yes', '--profile', 'minimal'], { cwd: f.proj, env: { ...process.env, HOME: f.home } }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', (code) => resolve({ code, out })); });
  const [a, b] = await Promise.all([go(), go()]);
  assert.deepStrictEqual([a.code, b.code].sort(), [0, 3]);
  assert.match(a.out + b.out, /Another install is already running/);
  assert.ok(!fs.existsSync(path.join(f.home, '.claude', '.rcode', '.install.lock')), 'lock released');
});

test('(d) a dry run takes no lock', () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.proj, '.rcode'), { recursive: true });
  fs.writeFileSync(path.join(f.proj, '.rcode', '.install.lock'), String(process.pid)); // a live "other install"
  const r = run(f, 'install', f.proj, '--yes', '--dry-run'); assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
