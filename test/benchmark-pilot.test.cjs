'use strict';
// The pilot harness, tested against a FAKE claude binary: zero real model runs happen here.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const B = require('../scripts/benchmark-pilot.cjs');

function fakeClaude(script) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-fc-')), 'claude'); fs.writeFileSync(f, `#!/usr/bin/env node\n${script}`); fs.chmodSync(f, 0o755); return f;
}
const SUCCESS = `
if (process.argv.includes('--version')) { console.log('9.9.9 (Fake)'); process.exit(0); }
const fs = require('fs');
const prompt = process.argv[process.argv.indexOf('-p') + 1];
if (/typo/.test(prompt)) fs.writeFileSync('README.md', fs.readFileSync('README.md', 'utf8').replace('recieve', 'receive'));
const out = (o) => console.log(JSON.stringify(o));
out({ type: 'system', subtype: 'init' });
out({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 5 }, content: [{ type: 'tool_use', id: 't1', name: 'Read' }, { type: 'tool_use', id: 't2', name: 'Edit' }] } });
out({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 5 }, content: [{ type: 'tool_use', id: 't1', name: 'Read' }] } });
out({ type: 'assistant', message: { id: 'm2', content: [{ type: 'tool_use', id: 't3', name: 'Task' }] } });
out({ type: 'result', subtype: 'success', is_error: false, num_turns: 3, duration_ms: 1234, total_cost_usd: 0.01, usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 900, cache_creation_input_tokens: 50 }, modelUsage: { 'claude-sonnet-5-5': {} } });
`;

test('parseStream: usage from the result, tool calls de-duplicated by id, Task counted as an agent spawn', () => {
  const text = [
    { type: 'assistant', message: { id: 'a', content: [{ type: 'tool_use', id: '1', name: 'Read' }, { type: 'tool_use', id: '2', name: 'Task' }] } },
    { type: 'assistant', message: { id: 'a', content: [{ type: 'tool_use', id: '1', name: 'Read' }] } },
    { type: 'result', subtype: 'success', num_turns: 2, usage: { input_tokens: 7, output_tokens: 3, cache_read_input_tokens: 11, cache_creation_input_tokens: 5 } },
  ].map((e) => JSON.stringify(e)).join('\n') + '\nnot json\n';
  const p = B.parseStream(text);
  assert.strictEqual(p.ok, true); assert.strictEqual(p.tool_calls, 2); assert.strictEqual(p.agent_spawns, 1);
  assert.deepStrictEqual(p.usage, { input_tokens: 7, output_tokens: 3, cache_read_input_tokens: 11, cache_creation_input_tokens: 5 });
});

test('parseStream: a host that exposes no usage yields null, never 0 and never an estimate', () => {
  const p = B.parseStream(JSON.stringify({ type: 'result', subtype: 'success' }));
  assert.ok(Object.values(p.usage).every((v) => v === null));
  assert.strictEqual(p.num_turns, null); assert.strictEqual(p.total_cost_usd, null);
});

test('parseStream: an error result or no result is not ok', () => {
  assert.strictEqual(B.parseStream(JSON.stringify({ type: 'result', subtype: 'error_max_turns', is_error: true })).ok, false);
  assert.strictEqual(B.parseStream('').ok, false);
});

test('runOne (native, fake claude): records usage, verifies the task result, and stores NO transcript text', () => {
  const raw = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-br-')), 'raw.jsonl');
  const rec = B.runOne({ config: 'native', task: 'T1', pilot: 'unit', claudeBin: fakeClaude(SUCCESS), real: false, rawPath: raw });
  assert.strictEqual(rec.ok, true); assert.strictEqual(rec.task_correct, true);
  assert.strictEqual(rec.usage.cache_read_input_tokens, 900); assert.strictEqual(rec.agent_spawns, 1);
  assert.strictEqual(rec.claude_version, '9.9.9 (Fake)'); assert.strictEqual(rec.setting_sources, 'project');
  const stored = fs.readFileSync(raw, 'utf8');
  assert.strictEqual(stored.trim().split('\n').length, 1);
  assert.ok(!/recieve|receive/.test(stored), 'no file/transcript content is persisted');
});

test('a wrong or missing edit is recorded as task_correct=false (fewer tokens is not success)', () => {
  const raw = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-br-')), 'raw.jsonl');
  const lazy = fakeClaude(SUCCESS.replace("if (/typo/.test(prompt))", "if (false)"));
  assert.strictEqual(B.runOne({ config: 'native', task: 'T1', pilot: 'unit', claudeBin: lazy, real: false, rawPath: raw }).task_correct, false);
});

test('limit detection is structured: an allowed rate-limit event is NOT a signal, a rejected one and stderr wording ARE', () => {
  const mk = (status) => `if (process.argv.includes('--version')) { console.log('9'); process.exit(0); }
console.log(JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status: '${status}' } }));
console.log(JSON.stringify({ type: 'result', subtype: 'success', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }));`;
  const raw = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-br-')), 'raw.jsonl');
  const ok = B.runOne({ config: 'native', task: 'T1', pilot: 'u', claudeBin: fakeClaude(mk('allowed')), real: false, rawPath: raw });
  assert.strictEqual(ok.limit_or_charge_signal, false); assert.deepStrictEqual(ok.rate_limit_statuses, ['allowed']);
  const bad = B.runOne({ config: 'native', task: 'T1', pilot: 'u', claudeBin: fakeClaude(mk('rejected')), real: false, rawPath: raw });
  assert.strictEqual(bad.limit_or_charge_signal, true); assert.match(bad.limit_evidence, /rejected/);
  // benign words in ordinary output (a repo that mentions credits or quotas) must not trip it
  const words = fakeClaude("if (process.argv.includes('--version')) { console.log('9'); process.exit(0); }\nconsole.log(JSON.stringify({ type: 'assistant', message: { id: 'x', content: [{ type: 'text', text: 'credit card quota rate limit overage' }] } }));\nconsole.log(JSON.stringify({ type: 'result', subtype: 'success' }));");
  assert.strictEqual(B.runOne({ config: 'native', task: 'T1', pilot: 'u', claudeBin: words, real: false, rawPath: raw }).limit_or_charge_signal, false);
});

test('failures and charge/limit signals are recorded, not hidden', () => {
  const raw = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-br-')), 'raw.jsonl');
  const limited = fakeClaude("if (process.argv.includes('--version')) { console.log('9'); process.exit(0); }\nconsole.error('Claude usage limit reached'); process.exit(1);");
  const rec = B.runOne({ config: 'native', task: 'T1', pilot: 'unit', claudeBin: limited, real: false, rawPath: raw });
  assert.strictEqual(rec.ok, false); assert.strictEqual(rec.exit_code, 1); assert.strictEqual(rec.limit_or_charge_signal, true);
});

test('nizam config: the fixture really gets this branch installed, including the task-gate and prompt hooks', () => {
  const dir = B.makeFixture('nizam');
  const settings = JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'));
  const cmds = JSON.stringify(settings.hooks);
  for (const h of ['task-gate', 'prompt-router', 'bash-guard', 'pre-edit']) assert.ok(cmds.includes(h), h);
  assert.ok(fs.existsSync(path.join(dir, '.rcode', 'bin', 'lib', 'dispatch.cjs')));
});

test('the harness refuses a seventh REAL run (the authorisation covers six)', () => {
  const raw = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-br-')), 'raw.jsonl');
  fs.writeFileSync(raw, Array.from({ length: 6 }, (_, i) => JSON.stringify({ pilot: 'p', real: true, i })).join('\n') + '\n');
  assert.throws(() => B.runOne({ config: 'native', task: 'T1', pilot: 'p', claudeBin: fakeClaude(SUCCESS), real: true, rawPath: raw }), /refusing: 6 real runs already recorded/);
  assert.doesNotThrow(() => B.runOne({ config: 'native', task: 'T1', pilot: 'other', claudeBin: fakeClaude(SUCCESS), real: true, rawPath: raw }), 'a different pilot id has its own count, but the count is per pilot');
});

test('summarize totals tokens only when usage exists', () => {
  const raw = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-br-')), 'raw.jsonl');
  const mk = (usage) => JSON.stringify({ pilot: 's', config: 'native', task: 'T1', ok: true, task_correct: true, usage, num_turns: 1, tool_calls: 1, agent_spawns: 0, wall_ms: 5 });
  fs.writeFileSync(raw, [mk({ input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 }), mk({ input_tokens: null, output_tokens: null, cache_read_input_tokens: null, cache_creation_input_tokens: null })].join('\n') + '\n');
  const s = B.summarize('s', raw);
  assert.strictEqual(s[0].total_tokens, 10); assert.strictEqual(s[1].total_tokens, null);
});

test('records the dispatch level the framework hook wrote (evidence that hooks ran), null for the bare host', () => {
  const raw = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-br-')), 'raw.jsonl');
  const asHook = fakeClaude(SUCCESS.replace("const out =", "require('fs').mkdirSync('.rcode/dispatch', { recursive: true }); require('fs').writeFileSync('.rcode/dispatch/current.json', JSON.stringify({ level: 'L0' }));\nconst out ="));
  assert.strictEqual(B.runOne({ config: 'nizam', task: 'T1', pilot: 'u', claudeBin: asHook, real: false, rawPath: raw }).dispatch_level_recorded, 'L0');
  assert.strictEqual(B.runOne({ config: 'native', task: 'T1', pilot: 'u', claudeBin: fakeClaude(SUCCESS), real: false, rawPath: raw }).dispatch_level_recorded, null);
});

test('makeFixture --ablate removes exactly the named installed surfaces and rejects unknown names', () => {
  const fs = require('fs'); const path = require('path');
  const { makeFixture } = require('../scripts/benchmark-pilot.cjs');
  const dir = makeFixture('nizam', { ablate: ['agents', 'claudemd'] });
  assert.equal(fs.existsSync(path.join(dir, '.claude', 'agents')), false);
  assert.equal(fs.existsSync(path.join(dir, 'CLAUDE.md')), false);
  assert.equal(fs.existsSync(path.join(dir, '.claude', 'commands')), true);
  assert.throws(() => makeFixture('nizam', { ablate: ['bogus'] }), /unknown ablation/);
});
