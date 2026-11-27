'use strict';
// P4-01: read-only MCP server driven by a scripted JSON-RPC client over stdio.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-mcp.cjs');
const L = require('../rcode/bin/lib/run-ledger.cjs');
const Lease = require('../rcode/bin/lib/run-lease.cjs');

function session(root, messages) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [SERVER], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, stdio: ['pipe', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => resolve(out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))));
    for (const m of messages) p.stdin.write(`${typeof m === 'string' ? m : JSON.stringify(m)}\n`);
    p.stdin.end();
  });
}
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });

test('initialize + tools/list: only read-only tools, no write/verify/approve/run tools', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-mcp-'));
  const r = await session(root, [rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '0' } }), { jsonrpc: '2.0', method: 'notifications/initialized' }, rpc(2, 'tools/list')]);
  assert.strictEqual(r.length, 2, 'the notification gets no response');
  assert.strictEqual(r[0].result.serverInfo.name, 'rcode-mcp');
  const names = r[1].result.tools.map((t) => t.name).sort();
  assert.deepStrictEqual(names, ['rcode_gate_list', 'rcode_route', 'rcode_run_status']);
  assert.ok(!names.some((n) => /claim|report|verify|grant|approve|run_gate|write|accept|halt/.test(n)));
});

test('rcode_route returns the advisory decision', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-mcp-'));
  const [r] = await session(root, [rpc(1, 'tools/call', { name: 'rcode_route', arguments: { intent: 'mutate', files: ['src/auth/login.ts'] } })]);
  const out = JSON.parse(r.result.content[0].text);
  assert.strictEqual(out.level, 'L3'); assert.strictEqual(out.advisory, true);
});

test('rcode_run_status lists and describes runs; unknown run is an RPC error; traversal is rejected', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-mcp-'));
  const { dir } = L.startRun(root, 'r1'); Lease.declareTask(dir, { task_id: 'A' });
  const rs = await session(root, [rpc(1, 'tools/call', { name: 'rcode_run_status', arguments: {} }), rpc(2, 'tools/call', { name: 'rcode_run_status', arguments: { run_id: 'r1' } }), rpc(3, 'tools/call', { name: 'rcode_run_status', arguments: { run_id: 'zzz' } }), rpc(4, 'tools/call', { name: 'rcode_run_status', arguments: { run_id: '../../etc' } })]);
  assert.strictEqual(JSON.parse(rs[0].result.content[0].text).runs[0].id, 'r1');
  assert.deepStrictEqual(JSON.parse(rs[1].result.content[0].text).counts, { ready: 1 });
  assert.ok(rs[2].error && rs[2].error.code === -32602);
  assert.ok(rs[3].result.isError === true || rs[3].error, 'traversal id is rejected');
});

test('unknown tool/method and malformed JSON are protocol errors, not crashes; ping works', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-mcp-'));
  const r = await session(root, [rpc(1, 'tools/call', { name: 'rcode_delete_everything', arguments: {} }), rpc(2, 'no/such'), '{not json', rpc(3, 'ping')]);
  assert.strictEqual(r[0].error.code, -32602);
  assert.strictEqual(r[1].error.code, -32601);
  assert.strictEqual(r[2].error.code, -32700);
  assert.deepStrictEqual(r[3].result, {});
});

test('rcode_gate_list reports approval state without running anything', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-mcp-')); fs.mkdirSync(path.join(root, '.rcode'));
  fs.writeFileSync(path.join(root, '.rcode', 'gates.json'), JSON.stringify({ gates: [{ id: 'build', argv: ['node', '-e', 'require("fs").writeFileSync("PWNED","x")'], required_for: ['task'] }] }));
  const [r] = await session(root, [rpc(1, 'tools/call', { name: 'rcode_gate_list', arguments: {} })]);
  const out = JSON.parse(r.result.content[0].text);
  assert.strictEqual(out.approved, false);
  assert.deepStrictEqual(out.gates.map((g) => g.id), ['build']);
  assert.ok(!fs.existsSync(path.join(root, 'PWNED')), 'listing gates must not execute them');
  assert.ok(!JSON.stringify(out).includes('writeFileSync'), 'argv is not exposed');
});
