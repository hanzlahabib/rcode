'use strict';
/**
 * run-ledger.cjs — P1-01: append-only JSONL run ledger.
 *
 *   .rcode/runs/<run_id>/events.jsonl   one event per line, one O_APPEND write
 *                                        per event (<4 KB), never modified in place
 *
 * fold() rebuilds task state deterministically from the events and tolerates a
 * torn last line (crash mid-append) and unknown/forward-compatible events. A
 * worker REPORTING a task is never completion: only `task_verified`, written by
 * completion.cjs after evidence checks, can make a task verified, and unknown
 * event types can never grant anything. Stdlib only; ships to consumer projects.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEMA_VERSION = 1;
const MAX_EVENT_BYTES = 4096;
const RUN_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const EVENT_TYPES = new Set([
  'run_started', 'task_ready', 'task_claimed', 'task_heartbeat', 'task_reported',
  'gate_recorded', 'task_verified', 'task_failed', 'task_cancelled',
  'approval_requested', 'approval_granted', 'budget_exceeded',
  'run_halted', 'run_resumed', 'task_quarantined', 'wave_merge', 'task_requeued',
]);

class LedgerError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function runsRoot(projectRoot) { return path.join(projectRoot, '.rcode', 'runs'); }

function runDir(projectRoot, runId) {
  if (!RUN_ID_RE.test(String(runId))) throw new LedgerError('INVALID_INPUT', `invalid run id: ${String(runId).slice(0, 40)}`);
  return path.join(runsRoot(projectRoot), runId);
}

function eventsPath(dir) { return path.join(dir, 'events.jsonl'); }

/** Append one event. Returns the stored event. */
function appendEvent(dir, ev, { now = Date.now() } = {}) {
  if (!ev || !EVENT_TYPES.has(ev.type)) throw new LedgerError('INVALID_INPUT', `unknown event type: ${ev && ev.type}`);
  const stored = { schema_version: SCHEMA_VERSION, ts: new Date(now).toISOString(), id: crypto.randomBytes(6).toString('hex'), ...ev };
  const line = JSON.stringify(stored) + '\n';
  if (Buffer.byteLength(line) > MAX_EVENT_BYTES) throw new LedgerError('INVALID_INPUT', `event exceeds ${MAX_EVENT_BYTES} bytes`);
  fs.mkdirSync(dir, { recursive: true });
  const fd = fs.openSync(eventsPath(dir), 'a', 0o644);
  try {
    // A crash can leave a torn last line with no newline; start on a fresh
    // line so the next good event is not glued onto the torn one.
    const size = fs.fstatSync(fd).size;
    let prefix = '';
    if (size > 0) {
      const b = Buffer.alloc(1);
      const rfd = fs.openSync(eventsPath(dir), 'r');
      try { fs.readSync(rfd, b, 0, 1, size - 1); } finally { fs.closeSync(rfd); }
      if (b[0] !== 0x0a) prefix = '\n';
    }
    fs.writeSync(fd, prefix + line);
  } finally { fs.closeSync(fd); }
  return stored;
}

/** Parse events.jsonl text; returns {events, skipped, tornTail}. */
function parseEvents(text) {
  const events = [];
  let skipped = 0;
  let tornTail = false;
  const lines = text.split('\n');
  const endsClean = text.endsWith('\n') || text === '';
  lines.forEach((l, i) => {
    if (!l.trim()) return;
    try {
      const e = JSON.parse(l);
      if (e && typeof e === 'object' && typeof e.type === 'string') events.push(e); else skipped++;
    } catch {
      skipped++;
      if (i === lines.length - 1 && !endsClean) tornTail = true;
    }
  });
  return { events, skipped, tornTail };
}

function readEvents(dir) {
  try { return parseEvents(fs.readFileSync(eventsPath(dir), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return { events: [], skipped: 0, tornTail: false };
    throw e;
  }
}

/** Deterministic fold of events into run + task state. `now` only affects lease_expired. */
function fold(events, { now = Date.now() } = {}) {
  const run = { id: null, started_at: null, status: 'unknown' };
  const tasks = {};
  const warnings = [];
  const task = (id) => (tasks[id] ||= {
    id, status: 'unknown', attempts: 0, depends_on: [], idempotency_key: null,
    claimed_by: null, attempt: 0, lease_expires_ms: null, last_heartbeat: null,
    commit_sha: null, gates: {}, verified: null,
  });
  for (const e of events) {
    switch (e.type) {
      case 'run_started': run.id = e.run_id ?? run.id; run.started_at = e.ts; run.status = 'running'; break;
      case 'task_ready': {
        const t = task(e.task_id);
        if (t.status === 'unknown') t.status = 'ready';
        t.depends_on = e.depends_on || t.depends_on;
        t.idempotency_key = e.idempotency_key ?? t.idempotency_key;
        break;
      }
      case 'task_claimed': {
        const t = task(e.task_id);
        t.status = 'claimed'; t.claimed_by = e.agent; t.attempt = e.attempt ?? t.attempt + 1;
        t.attempts = Math.max(t.attempts, t.attempt);
        t.lease_expires_ms = Date.parse(e.ts) + (e.ttl_s || 0) * 1000;
        break;
      }
      case 'task_heartbeat': {
        const t = task(e.task_id);
        if (t.status === 'claimed' && t.claimed_by === e.agent && (e.attempt ?? t.attempt) === t.attempt) {
          t.last_heartbeat = e.ts; t.lease_expires_ms = Date.parse(e.ts) + (e.ttl_s || 0) * 1000;
        }
        break;
      }
      case 'task_reported': {
        const t = task(e.task_id);
        if (t.status !== 'verified') { t.status = 'reported'; t.commit_sha = e.commit_sha ?? t.commit_sha; }
        break;
      }
      case 'gate_recorded': task(e.task_id).gates[e.gate_id] = {
        exit_code: e.exit_code ?? null, status: e.status, head: e.git_head, tree_dirty: e.tree_dirty,
        evidence_path: e.evidence_path, evidence_sha256: e.evidence_sha256, valid: e.evidence_valid !== false, attempt: e.attempt ?? null, ts: e.ts,
      }; break;
      case 'task_verified': {
        const t = task(e.task_id);
        t.status = 'verified'; t.verified = { head: e.git_head, evidence: e.evidence || [], accepted_unverified: !!e.accepted_unverified, ts: e.ts };
        break;
      }
      case 'task_failed': task(e.task_id).status = 'failed'; break;
      case 'task_cancelled': task(e.task_id).status = 'cancelled'; break;
      case 'task_requeued': {
        // A reported-but-refused task goes back for another attempt (attempt count is kept so max_attempts still stops a loop).
        const t = task(e.task_id);
        if (t.status !== 'verified' && t.status !== 'quarantined') { t.status = 'ready'; t.claimed_by = null; t.lease_expires_ms = null; t.requeue_reason = e.reason ?? null; t.gates = {}; }
        break;
      }
      case 'wave_merge': break; // audit trail only
      case 'run_halted': run.status = 'halted'; run.halt_reason = e.reason ?? null; break;
      case 'run_resumed': if (run.status === 'halted') { run.status = 'running'; run.resumed_by = e.by ?? null; } break;
      case 'task_quarantined': { const t = task(e.task_id); t.status = 'quarantined'; t.quarantine_reason = e.reason ?? null; break; }
      case 'approval_requested': case 'approval_granted': case 'budget_exceeded': break; // recorded, not interpreted here
      default: warnings.push(`unknown event type skipped: ${e.type}`);
    }
  }
  for (const t of Object.values(tasks)) {
    t.lease_expired = t.status === 'claimed' && t.lease_expires_ms != null && t.lease_expires_ms < now;
  }
  return { run, tasks, event_count: events.length, warnings };
}

function foldRun(dir, opts) {
  const { events, skipped, tornTail } = readEvents(dir);
  const f = fold(events, opts);
  return { ...f, skipped_lines: skipped, torn_tail: tornTail };
}

function startRun(projectRoot, runId = `r-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`, meta = {}) {
  const dir = runDir(projectRoot, runId);
  if (fs.existsSync(eventsPath(dir))) throw new LedgerError('INVALID_INPUT', `run already exists: ${runId}`);
  appendEvent(dir, { type: 'run_started', run_id: runId, ...meta });
  return { run_id: runId, dir };
}

module.exports = { SCHEMA_VERSION, MAX_EVENT_BYTES, EVENT_TYPES, LedgerError, runDir, runsRoot, eventsPath, appendEvent, parseEvents, readEvents, fold, foldRun, startRun };
