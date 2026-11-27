'use strict';
// Directive: clean uninstall for Codex/Antigravity global installs. Real CLI, isolated HOME. Only files and entries
// the framework demonstrably owns are removed; everything the user wrote survives byte-for-byte.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'cli', 'index.js');

function fixture() {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-cg-')));
  const proj = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-cgp-')));
  spawnSync('git', ['init', '-q'], { cwd: proj });
  const user = {
    codexHooks: JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'my-codex-hook.sh' }] }] } }, null, 2),
    codexAgents: '# my codex notes\nkeep me\n',
    codexSkill: '# my own skill\n',
    agSettings: JSON.stringify({ theme: 'dark', hooks: { UserPrompt: [{ hooks: [{ type: 'command', command: 'my-ag-hook.sh' }] }] } }, null, 2),
    homeRcode: '{"keep":"me"}\n',
  };
  const w = (rel, text) => { const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  w('.codex/hooks.json', user.codexHooks); w('.codex/AGENTS.md', user.codexAgents); w('.codex/skills/my-own-skill/SKILL.md', user.codexSkill);
  w('.gemini/antigravity/settings.json', user.agSettings); w('.rcode/decisions.jsonl', user.homeRcode);
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: proj, env: { ...process.env, HOME: home }, encoding: 'utf8' });
  return { home, proj, user, run, read: (rel) => fs.readFileSync(path.join(home, rel), 'utf8') };
}

test('install then uninstall leaves no rcode file under ~/.codex or ~/.gemini and no router in ~/.rcode; user content is byte-identical', () => {
  const f = fixture();
  for (const ide of ['codex', 'antigravity']) assert.strictEqual(f.run('install', f.proj, '--yes', '--global', '--ide', ide).status, 0, ide);
  assert.ok(fs.readdirSync(path.join(f.home, '.codex', 'skills')).some((n) => n.startsWith('rcode-')), 'install put skills in place');
  assert.match(f.read('.codex/hooks.json'), /rcode-slash-router/);
  const u = f.run('uninstall', '--yes'); assert.strictEqual(u.status, 0, u.stderr);

  // framework-owned things are gone
  assert.deepStrictEqual(fs.readdirSync(path.join(f.home, '.codex', 'skills')).filter((n) => n.startsWith('rcode-')), []);
  assert.doesNotMatch(f.read('.codex/hooks.json'), /rcode/);
  assert.doesNotMatch(f.read('.gemini/antigravity/settings.json'), /rcode/);
  assert.ok(!fs.existsSync(path.join(f.home, '.rcode', 'slash-commands')));
  assert.ok(!fs.existsSync(path.join(f.home, '.rcode', 'bin')));

  // everything the user wrote survives
  assert.deepStrictEqual(JSON.parse(f.read('.codex/hooks.json')), JSON.parse(f.user.codexHooks));
  assert.strictEqual(f.read('.codex/AGENTS.md'), f.user.codexAgents);
  assert.strictEqual(f.read('.codex/skills/my-own-skill/SKILL.md'), f.user.codexSkill);
  assert.strictEqual(f.read('.rcode/decisions.jsonl'), f.user.homeRcode, 'unrelated ~/.rcode data is not swept');
  assert.deepStrictEqual(JSON.parse(f.read('.gemini/antigravity/settings.json')), JSON.parse(f.user.agSettings));
});

test('uninstall with nothing installed is a clean no-op that touches no user file', () => {
  const f = fixture();
  const before = { h: f.read('.codex/hooks.json'), a: f.read('.codex/AGENTS.md'), s: f.read('.gemini/antigravity/settings.json') };
  assert.strictEqual(f.run('uninstall', '--yes').status, 0);
  assert.deepStrictEqual({ h: f.read('.codex/hooks.json'), a: f.read('.codex/AGENTS.md'), s: f.read('.gemini/antigravity/settings.json') }, before);
});

test('Gemini CLI is honestly reported as not implemented, so there is nothing of its to leave behind', () => {
  const f = fixture();
  const r = f.run('install', f.proj, '--yes', '--global', '--ide', 'gemini');
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /Gemini CLI install not yet implemented/);
  assert.ok(!fs.existsSync(path.join(f.home, '.gemini', 'rcode')));
});
