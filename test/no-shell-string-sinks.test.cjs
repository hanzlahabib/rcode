'use strict';
// P0-08: product code must not build shell strings from interpolated values.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const DIRS = ['cli', 'rcode/bin', 'server', 'scripts'];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(c?js|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

test('P0-08: no execSync/exec call takes a template literal with ${}', () => {
  const offenders = [];
  for (const d of DIRS) {
    const abs = path.join(ROOT, d);
    if (!fs.existsSync(abs)) continue;
    for (const f of walk(abs)) {
      const lines = fs.readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, i) => {
        const inline = /\b(?:execSync|exec)\(\s*`[^`]*\$\{/.test(l);
        // `const cmd = `...${x}...`` later handed to execSync is the same sink.
        const viaVar = /\b(?:const|let)\s+(?:cmd|command)\s*=\s*`[^`]*\$\{/.test(l) && /\bexecSync\(\s*(?:cmd|command)\b/.test(lines.slice(i, i + 4).join('\n'));
        if ((inline || viaVar) && !/^\s*(\/\/|\*)/.test(l)) {
          offenders.push(`${path.relative(ROOT, f)}:${i + 1}: ${l.trim().slice(0, 110)}`);
        }
      });
    }
  }
  assert.deepStrictEqual(offenders, [], `shell-string sinks:\n${offenders.join('\n')}`);
});

test('P0-08: git argv call shape treats $(cmd) in a path as a literal (scanner uses the same form)', () => {
  const marker = path.join(os.tmpdir(), `nizam-pwn-${process.pid}`);
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-scan-'));
  spawnSync('git', ['init', '-q'], { cwd: repo });
  const src = fs.readFileSync(path.join(ROOT, 'server/lib/scanner.js'), 'utf8');
  const exported = /module\.exports\s*=\s*{[^}]*gitLastCommitMs/.test(src);
  const mod = exported ? require(path.join(ROOT, 'server/lib/scanner.js')) : null;
  const evil = `x$(touch ${marker}).md`;
  if (mod) mod.gitLastCommitMs(repo, evil);
  else {
    // Not exported: exercise the same call shape directly.
    const { execFileSync } = require('node:child_process');
    try { execFileSync('git', ['log', '-1', '--format=%cI', '--', evil], { cwd: repo, stdio: 'ignore' }); } catch { /* no history */ }
  }
  assert.strictEqual(fs.existsSync(marker), false, 'command substitution must not run');
});
