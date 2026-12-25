#!/usr/bin/env node
'use strict';
/**
 * rcode-mcp.cjs — P4-01: minimal, READ-ONLY MCP server over stdio
 * (newline-delimited JSON-RPC 2.0). Tools: rcode_route (pure advisory),
 * rcode_run_status, rcode_gate_list. There is deliberately no tool that claims,
 * reports, verifies, runs a gate, approves or writes anything: those stay in
 * the CLI where the human approval and gate rules live.
 * Stdlib only. Validated against a scripted client in tests; NOT yet against a
 * live Claude Code session.
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(process.env.RCODE_PROJECT_ROOT || process.cwd());
const LIB = path.join(__dirname, 'lib');
const PROTOCOL = '2024-11-05';

const TOOLS = [
  { name: 'rcode_route', description: 'Advisory task-routing decision (L0-L3) for given facts. Pure; executes nothing.',
    inputSchema: { type: 'object', properties: { intent: { enum: ['read', 'mutate', 'unknown'] }, files: { type: 'array', items: { type: 'string' } }, mode: { enum: ['auto', 'fast', 'balanced', 'deep'] }, description: { type: 'string' } }, additionalProperties: true } },
  { name: 'rcode_run_status', description: 'Status and task counts of a run ledger (read-only). Omit run_id to list runs.',
    inputSchema: { type: 'object', properties: { run_id: { type: 'string' } } } },
  { name: 'rcode_gate_list', description: 'Configured verification gates and whether the gate file is human-approved (read-only).', inputSchema: { type: 'object', properties: {} } },
];

function callTool(name, args) {
  if (name === 'rcode_route') return require(path.join(LIB, 'route.cjs')).route(args || {});
  if (name === 'rcode_gate_list') {
    const g = require(path.join(LIB, 'gate-runner.cjs')).loadGates(ROOT);
    return { present: g.present, approved: g.approved, gates: g.gates.map((x) => ({ id: x.id, required_for: x.required_for || [] })) };
  }
  if (name === 'rcode_run_status') {
    const L = require(path.join(LIB, 'run-ledger.cjs'));
    const summarize = (id) => {
      const f = L.foldRun(L.runDir(ROOT, id)); const counts = {};
      for (const t of Object.values(f.tasks)) counts[t.status] = (counts[t.status] || 0) + 1;
      return { id, status: f.run.status, counts, expired_leases: Object.values(f.tasks).filter((t) => t.lease_expired).map((t) => t.id) };
    };
    if (args && args.run_id) { if (!fs.existsSync(L.eventsPath(L.runDir(ROOT, args.run_id)))) throw Object.assign(new Error('run not found'), { rpc: -32602 }); return summarize(args.run_id); }
    let ids = []; try { ids = fs.readdirSync(L.runsRoot(ROOT), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { /* none */ }
    return { runs: ids.map(summarize) };
  }
  throw Object.assign(new Error(`unknown tool: ${name}`), { rpc: -32602 });
}

function handle(msg) {
  const { id, method, params } = msg;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (id === undefined) return null; // notification: no response
  switch (method) {
    case 'initialize': return reply({ protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'rcode-mcp', version: '0.1.0' } });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': {
      try {
        const out = callTool(params && params.name, params && params.arguments);
        return reply({ content: [{ type: 'text', text: JSON.stringify(out) }], isError: false });
      } catch (e) {
        if (e.rpc) return fail(e.rpc, e.message);
        return reply({ content: [{ type: 'text', text: String(e.message).slice(0, 300) }], isError: true });
      }
    }
    default: return fail(-32601, `method not found: ${method}`);
  }
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }) + '\n'); return; }
    const out = handle(msg);
    if (out) process.stdout.write(JSON.stringify(out) + '\n');
  });
}

module.exports = { handle, TOOLS };
