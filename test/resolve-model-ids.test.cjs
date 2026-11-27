'use strict';
// P0-09: one canonical agent id; resolve-model works for every agent in both id forms
// and the quality profile actually differentiates.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');
const AGENTS = fs.readdirSync(path.join(__dirname, '..', 'rcode', 'agents'))
  .filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));

function resolve(profile, id) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-model-'));
  fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, '.rcode', 'config.yaml'), `model_profile: ${profile}\n`);
  const r = spawnSync(process.execPath, [TOOLS, 'resolve-model', id], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('P0-09: all agents resolve under quality, in both id forms', () => {
  assert.strictEqual(AGENTS.length, 46);
  const failures = [];
  for (const stem of AGENTS) {
    for (const id of [stem, stem.replace(/^rcode-/, '')]) {
      const r = resolve('quality', id);
      if (r.code !== 0 || !JSON.parse(r.out).model) failures.push(`${id}: ${(r.err || r.out).slice(0, 80)}`);
    }
  }
  assert.deepStrictEqual(failures, []);
});

test('P0-09: quality profile differentiates a reasoning agent from a utility agent', () => {
  const hi = JSON.parse(resolve('quality', 'rcode-sadiq').out).model;
  const lo = JSON.parse(resolve('quality', 'rcode-fixer').out).model;
  const bal = JSON.parse(resolve('balanced', 'rcode-sadiq').out).model;
  assert.notStrictEqual(hi, lo);
  assert.notStrictEqual(hi, bal);
});

test('P0-09: unknown agent still errors', () => {
  assert.notStrictEqual(resolve('quality', 'rcode-nobody').code, 0);
});

test('P0-09: every Task(subagent_type=...) in workflows names a real agent or a host built-in', () => {
  const root = path.join(__dirname, '..', 'rcode');
  const builtin = new Set(['general-purpose', 'Explore', 'Plan', 'claude-code-guide', 'statusline-setup']);
  const known = new Set(AGENTS);
  const bad = new Set();
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); continue; }
      if (!/\.md$/.test(e.name) || !/workflows|commands|skills/.test(p)) continue;
      for (const m of fs.readFileSync(p, 'utf8').matchAll(/subagent_type\s*[=:]\s*["']([a-z0-9-]+)["']/g)) {
        if (!known.has(m[1]) && !builtin.has(m[1])) bad.add(`${path.relative(root, p)}: ${m[1]}`);
      }
    }
  })(root);
  assert.deepStrictEqual([...bad], []);
});
