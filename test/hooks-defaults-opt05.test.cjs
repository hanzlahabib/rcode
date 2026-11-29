'use strict';
// OPT-05: bash-guard + post-commit are registered by default in settings-hooks.json.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const TEMPLATE = path.join(__dirname, '..', 'rcode', 'templates', 'settings-hooks.json');

function commands(hooks) {
  const out = [];
  const walk = (v) => {
    if (!v) return;
    if (typeof v === 'string') { out.push(v); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(hooks);
  return out;
}

test('settings-hooks.json registers bash-guard (PreToolUse Bash) and post-commit (PostToolUse) by default', () => {
  const t = JSON.parse(fs.readFileSync(TEMPLATE, 'utf8'));
  const cmds = commands(t.hooks);
  assert.ok(cmds.some((c) => /bash-guard/.test(c)), 'bash-guard missing from default hooks template');
  assert.ok(cmds.some((c) => /post-commit/.test(c)), 'post-commit missing from default hooks template');

  const bashMatchers = (t.hooks.PreToolUse || []).filter((e) => /Bash/.test(e.matcher || ''));
  assert.ok(bashMatchers.some((e) => (e.hooks || []).some((h) => /bash-guard/.test(h.command || ''))),
    'bash-guard must be on PreToolUse Bash');

  const post = (t.hooks.PostToolUse || []).flatMap((e) => e.hooks || []);
  assert.ok(post.some((h) => /post-commit/.test(h.command || '')),
    'post-commit must be on PostToolUse');
});
