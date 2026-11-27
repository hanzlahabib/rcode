'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const M = require('../rcode/bin/lib/memory-select.cjs');

function project(sections) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-ms-'));
  fs.mkdirSync(path.join(d, '.rcode', 'memory', 'project'), { recursive: true });
  fs.writeFileSync(path.join(d, '.rcode', 'memory', 'project', 'decisions.md'), '# Decisions\n\n' + sections.map(([h, b]) => `## ${h}\n${b}\n\n`).join(''));
  fs.writeFileSync(path.join(d, '.rcode', 'state.json'), JSON.stringify({ phases: [{ number: 1, name: 'payments webhook retries', status: 'executing', goal: 'payments webhook retries' }], current_phase: 1 }));
  return d;
}

test('an over-budget file keeps the section that matches the active phase, not just its head', () => {
  const filler = 'unrelated filler sentence about colours and fonts. '.repeat(30);
  const d = project([['Colour palette', filler], ['Font choice', filler], ['Payments webhook retries', 'Use exponential backoff for payments webhook retries; cap at 5 attempts.'], ['Footer', filler]]);
  const sel = M.selectMemoryChunks(d, { budgetTokens: 250 });
  const text = sel.chunks.map((c) => c.excerpt).join('\n');
  assert.match(text, /exponential backoff/, 'the matching section survived truncation');
  assert.ok(sel.totalTokens <= 250 + 20, `within budget (got ${sel.totalTokens})`);
  assert.match(text, /^# Decisions/m, 'preamble kept');
});

test('a file with no sections still falls back to a head excerpt within budget', () => {
  const d = project([]);
  fs.writeFileSync(path.join(d, '.rcode', 'memory', 'project', 'decisions.md'), 'plain paragraph. '.repeat(400));
  const sel = M.selectMemoryChunks(d, { budgetTokens: 100 });
  assert.ok(sel.chunks.length === 1 && sel.totalTokens <= 120);
});
