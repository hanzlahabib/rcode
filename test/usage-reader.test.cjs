'use strict';
// OPT-00/06: usage comes from provider-reported fields only; unknown stays null.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const U = require('../rcode/bin/lib/usage-reader.cjs');
const HOOK = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-hooks.cjs');

const line = (id, usage, extra = {}) => JSON.stringify({ timestamp: '2026-11-27T10:00:00Z', message: { id, role: 'assistant', model: 'claude-sonnet-5-5', usage, content: [{ type: 'text', text: 'SECRET-MESSAGE-TEXT' }] }, ...extra });

test('sums per message id once (streamed duplicates collapse), last usage wins', () => {
  const t = [line('m1', { input_tokens: 10, output_tokens: 1 }), line('m1', { input_tokens: 10, output_tokens: 7 }), line('m2', { input_tokens: 5, output_tokens: 2, cache_read_input_tokens: 100 })].join('\n');
  const r = U.summarizeTranscriptText(t);
  assert.strictEqual(r.messages, 2);
  assert.strictEqual(r.totals.input_tokens, 15);
  assert.strictEqual(r.totals.output_tokens, 9);
  assert.strictEqual(r.totals.cache_read_input_tokens, 100);
  assert.strictEqual(r.totals.cache_creation_input_tokens, null, 'never reported -> null, not 0');
});

test('no usage in the transcript -> all null, zero messages', () => {
  const r = U.summarizeTranscriptText(JSON.stringify({ message: { role: 'user', content: 'hi' } }));
  assert.strictEqual(r.messages, 0);
  assert.ok(Object.values(r.totals).every((v) => v === null));
});

test('no message text leaks into the result; torn/garbage lines are skipped', () => {
  const r = U.summarizeTranscriptText(`${line('m1', { input_tokens: 1, output_tokens: 1 })}\nnot json\n{"torn":`);
  assert.ok(!JSON.stringify(r).includes('SECRET-MESSAGE-TEXT'));
  assert.strictEqual(r.skipped_lines, 2);
});

test('non-numeric / negative usage values are rejected as null', () => {
  const r = U.summarizeTranscriptText(line('m1', { input_tokens: '5', output_tokens: -3 }));
  assert.strictEqual(r.totals.input_tokens, null);
  assert.strictEqual(r.totals.output_tokens, null);
});

test('a transcript path outside ~/.claude is refused', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-uh-'));
  fs.mkdirSync(path.join(home, '.claude'));
  const outside = path.join(home, 'elsewhere.jsonl'); fs.writeFileSync(outside, line('m1', { input_tokens: 1 }));
  assert.strictEqual(U.readTranscriptUsage(outside, { home }).ok, false);
  const inside = path.join(home, '.claude', 'projects', 'p', 's.jsonl'); fs.mkdirSync(path.dirname(inside), { recursive: true }); fs.writeFileSync(inside, line('m1', { input_tokens: 1, output_tokens: 2 }));
  assert.strictEqual(U.readTranscriptUsage(inside, { home }).totals.output_tokens, 2);
});

test('cost-track hook: transcript_path produces a snapshot with nulls for unknown fields', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-uh-'));
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-up-'));
  const tp = path.join(home, '.claude', 'projects', 'p', 's.jsonl'); fs.mkdirSync(path.dirname(tp), { recursive: true });
  fs.writeFileSync(tp, line('m1', { input_tokens: 3, output_tokens: 4 }));
  const r = spawnSync(process.execPath, [HOOK, 'cost-track'], { cwd: proj, input: JSON.stringify({ transcript_path: tp, session_id: 'abc' }), env: { ...process.env, HOME: home }, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  const rec = JSON.parse(fs.readFileSync(path.join(proj, '.rcode', 'telemetry', 'cost.jsonl'), 'utf8').trim());
  assert.strictEqual(rec.source, 'transcript');
  assert.strictEqual(rec.input_tokens, 3);
  assert.strictEqual(rec.cache_read_input_tokens, null);
});

test('cost-track hook: direct payload with missing fields records null, not 0', () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-up-'));
  spawnSync(process.execPath, [HOOK, 'cost-track'], { cwd: proj, input: JSON.stringify({ usage: { input_tokens: 9 } }), encoding: 'utf8' });
  const rec = JSON.parse(fs.readFileSync(path.join(proj, '.rcode', 'telemetry', 'cost.jsonl'), 'utf8').trim());
  assert.strictEqual(rec.input_tokens, 9);
  assert.strictEqual(rec.output_tokens, null);
});
