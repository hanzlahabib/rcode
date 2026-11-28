'use strict';
/**
 * run-cli.cjs — P1-02: `rcode-tools run ...` and `rcode-tools gate ...` with one
 * JSON envelope on stdout: {ok, data, error:{code,message}|null, schema_version}.
 * Diagnostics go to stderr. Exit code is 0 only when ok. This is the contract a
 * later MCP wrapper would reuse. Stdlib only.
 */
const L = require('./run-ledger.cjs');
const Lease = require('./run-lease.cjs');
const G = require('./gate-runner.cjs');
const M = require('./gate-mutation.cjs');
const C = require('./completion.cjs');
const { execFileSync } = require('child_process');

const ENVELOPE_VERSION = 1;
// Event types a caller may append by hand. gate_recorded / task_verified / task_claimed
// are written only by the gate runner, the completion grant and the lease code.
const MANUAL_EVENTS = new Set(['task_ready', 'task_failed', 'task_cancelled', 'approval_requested', 'budget_exceeded']);

const ok = (data) => ({ ok: true, data, error: null, schema_version: ENVELOPE_VERSION });
const err = (code, message) => ({ ok: false, data: null, error: { code, message }, schema_version: ENVELOPE_VERSION });

function flags(args) {
  const pos = []; const f = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) { const k = args[i].slice(2); const next = args[i + 1]; if (next === undefined || next.startsWith('--')) f[k] = true; else { f[k] = next; i++; } } else pos.push(args[i]);
  }
  return { pos, f };
}

function commitsFor(root) {
  return (taskId) => {
    try {
      return execFileSync('git', ['log', '--format=%h', '-F', `--grep=${taskId}`, '-20'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })
        .toString().split('\n').filter(Boolean);
    } catch { return []; }
  };
}

async function dispatch(family, args, { projectRoot }) {
  try {
    const { pos, f } = flags(args);
    const sub = pos[0];
    if (family === 'gate') return await gate(sub, pos.slice(1), f, projectRoot);
    if (family === 'wave') {
      const W = require('./wave-merge.cjs');
      const rd = typeof f.run === 'string' ? L.runDir(projectRoot, f.run) : undefined;
      if (sub === 'preflight') return ok(W.preflight(projectRoot, { runDir: rd }));
      if (sub === 'merge') { const r = W.merge(projectRoot, pos[1], { message: typeof f.message === 'string' ? f.message : undefined, ownedFiles: f.owned ? String(f.owned).split(',') : [], runDir: rd }); return ['merged', 'already_merged'].includes(r.result) ? ok(r) : { ...err('GATE_FAILED', `merge ${r.result}: ${r.reason || (r.files || []).join(', ')}`), data: r }; }
      if (sub === 'cleanup') { const r = W.cleanup(projectRoot, pos[1], { worktree: typeof f.worktree === 'string' ? f.worktree : undefined, runDir: rd }); return r.removed ? ok(r) : { ...err('GATE_FAILED', r.reason), data: r }; }
      return err('INVALID_INPUT', `unknown wave subcommand: ${sub}. Valid: preflight merge cleanup`);
    }
    const runDir = pos[1] ? L.runDir(projectRoot, pos[1]) : null;
    switch (sub) {
      case 'start': { const r = L.startRun(projectRoot, typeof f.id === 'string' ? f.id : undefined); return ok({ run_id: r.run_id }); }
      case 'status': case 'fold': {
        const s = L.foldRun(runDir);
        if (sub === 'fold') return ok(s);
        const counts = {};
        for (const t of Object.values(s.tasks)) counts[t.status] = (counts[t.status] || 0) + 1;
        return ok({ run: s.run, counts, expired_leases: Object.values(s.tasks).filter((t) => t.lease_expired).map((t) => t.id), torn_tail: s.torn_tail, skipped_lines: s.skipped_lines });
      }
      case 'recover': return ok(Lease.recover(runDir, { commitsFor: commitsFor(projectRoot) }));
      case 'ready': return ok(Lease.declareTask(runDir, { task_id: pos[2], depends_on: f.deps ? String(f.deps).split(',') : [], plan_id: f.plan || null, base_sha: f['base-sha'] || null }));
      case 'claim': { const r = Lease.claim(runDir, { task_id: pos[2], agent: f.agent, ttl_s: f.ttl ? Number(f.ttl) : undefined }); return r.claimed ? ok(r) : { ...err(r.reason, `claim refused: ${r.reason}`), data: r }; }
      case 'heartbeat': return ok(Lease.heartbeat(runDir, { task_id: pos[2], agent: f.agent, nonce: f.nonce }));
      case 'report': return ok(Lease.report(runDir, { task_id: pos[2], agent: f.agent, nonce: f.nonce, commit_sha: f.commit || null }));
      case 'fail': return ok(Lease.fail(runDir, { task_id: pos[2], agent: f.agent, nonce: f.nonce, reason: f.reason || '' }));
      case 'event': {
        const type = pos[2];
        if (!MANUAL_EVENTS.has(type)) return err('APPROVAL_REQUIRED', `event type '${type}' cannot be appended by hand; it is written only by its owning command`);
        const payload = pos[3] ? JSON.parse(pos[3]) : {};
        return ok(L.appendEvent(runDir, { ...payload, type }));
      }
      case 'requeue': return ok(Lease.requeue(runDir, { task_id: pos[2], reason: f.reason }));
      case 'halt': return ok(Lease.halt(runDir, { reason: f.reason }));
      case 'resume': return ok(Lease.resume(runDir, { by: f.by }));
      case 'quarantine': return ok(Lease.quarantine(runDir, { task_id: pos[2], reason: f.reason }));
      case 'grant': { const r = C.grant(projectRoot, runDir, pos[2]); return r.granted ? ok(r) : { ...err(r.code || 'GATE_FAILED', r.reasons.join('; ')), data: r }; }
      case 'accept': return ok(C.acceptUnverified(runDir, pos[2], { by: f.by, reason: f.reason }));
      default: return err('INVALID_INPUT', `unknown run subcommand: ${sub}. Valid: start status fold recover ready claim heartbeat report fail event requeue halt resume quarantine grant accept`);
    }
  } catch (e) {
    return err(e.code && /^[A-Z_]+$/.test(e.code) ? e.code : 'INVALID_INPUT', String(e.message).slice(0, 500));
  }
}

async function gate(sub, pos, f, root) {
  switch (sub) {
    case 'list': { const g = G.loadGates(root); return ok({ present: g.present, approved: g.approved, gates: g.gates.map((x) => ({ id: x.id, required_for: x.required_for || [] })) }); }
    case 'approve': return ok(G.approve(root));
    case 'run': {
      const runId = f.run;
      if (!runId) return err('INVALID_INPUT', 'gate run needs --run <run_id>');
      const r = await G.runGate(root, L.runDir(root, runId), { gate_id: pos[0], task_id: f.task || null });
      return r.status === 'passed' && r.evidence_valid ? ok(r) : { ...err('GATE_FAILED', `gate ${pos[0]}: ${r.status}`), data: r };
    }
    case 'mutation-check': {
      if (!f.run || !f.file || (f.append == null && (f.find == null || f.replace == null))) return err('INVALID_INPUT', 'gate mutation-check <id> needs --run <run_id> --file <path> and either --append <text> or --find <text> --replace <text>');
      const r = await M.mutationCheck(root, L.runDir(root, f.run), { gate_id: pos[0], file: f.file, find: f.find, replace: f.replace, append: f.append });
      return r.verdict === 'honest' ? ok(r) : { ...err(r.verdict === 'vacuous' ? 'GATE_VACUOUS' : 'GATE_INCONCLUSIVE', `gate ${pos[0]} is ${r.verdict} for this break`), data: r };
    }
    default: return err('INVALID_INPUT', `unknown gate subcommand: ${sub}. Valid: list approve run mutation-check`);
  }
}

module.exports = { dispatch, ENVELOPE_VERSION };
