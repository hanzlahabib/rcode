'use strict';
/**
 * gate-runner.cjs — P2-01: run approved verification gates and record what
 * actually happened (exit code, signal, HEAD, dirty tree, output hash).
 *
 * Gates live in .rcode/gates.json: {gates:[{id, argv:[...], cwd, timeout_s,
 * required_for:["task","phase"]}]}. A gate runs only if the file's sha256 matches
 * .rcode/gates.approved (written by the human `gate approve`); commands run with
 * execFile semantics (spawn, shell:false), never through a shell, with the
 * working directory contained in the project. On timeout the whole process
 * group is killed. Evidence is written once (mode 0444) and its hash goes into
 * the ledger event.
 *
 * Trust model: evidence is written by this tool, but a process running as the
 * same OS user can still forge files. Treat evidence as tamper-EVIDENT (hash
 * mismatches are detected), not tamper-PROOF. Stdlib only.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const L = require('./run-ledger.cjs');

const TAIL_BYTES = 4096;
const OUTPUT_CAP_BYTES = 8 * 1024 * 1024;
const DEFAULT_TIMEOUT_S = 120;
const MAX_TIMEOUT_S = 3600;

const gatesPath = (root) => path.join(root, '.rcode', 'gates.json');
const approvedPath = (root) => path.join(root, '.rcode', 'gates.approved');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function git(root, args) {
  try { return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; }
}
const gitHead = (root) => git(root, ['rev-parse', 'HEAD']);
/** Dirty tracked/untracked files, ignoring rcode's own bookkeeping under .rcode/. */
function treeDirty(root) {
  const out = git(root, ['status', '--porcelain', '--untracked-files=normal']);
  if (out == null) return null;
  return out.split('\n').filter(Boolean).some((l) => !/^\S+\s+"?\.rcode\//.test(l));
}

function loadGates(root) {
  let raw;
  try { raw = fs.readFileSync(gatesPath(root)); } catch { return { gates: [], approved: false, sha: null, present: false }; }
  let parsed;
  try { parsed = JSON.parse(raw.toString('utf8')); } catch { throw new L.LedgerError('INVALID_INPUT', '.rcode/gates.json is not valid JSON'); }
  const gates = Array.isArray(parsed.gates) ? parsed.gates : [];
  for (const g of gates) {
    if (!g.id || !Array.isArray(g.argv) || g.argv.length === 0 || g.argv.some((a) => typeof a !== 'string')) {
      throw new L.LedgerError('INVALID_INPUT', `gate ${g.id || '(no id)'} needs id and argv: string[]`);
    }
  }
  const sha = sha256(raw);
  let approved = false;
  try { approved = fs.readFileSync(approvedPath(root), 'utf8').trim() === sha; } catch { /* not approved */ }
  return { gates, approved, sha, present: true };
}

/** Human step: pin the exact gates.json content that may run. */
function approve(root) {
  const g = loadGates(root);
  if (!g.present) throw new L.LedgerError('INVALID_INPUT', 'no .rcode/gates.json to approve');
  fs.writeFileSync(approvedPath(root), g.sha + '\n', { mode: 0o600 });
  return { approved: true, sha256: g.sha, gates: g.gates.map((x) => x.id) };
}

function containedCwd(root, rel) {
  const base = fs.realpathSync(root);
  const abs = fs.realpathSync(path.resolve(base, rel || '.'));
  if (abs !== base && !abs.startsWith(base + path.sep)) throw new L.LedgerError('INVALID_INPUT', `gate cwd escapes the project: ${rel}`);
  return abs;
}

function runProcess(argv, cwd, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    let child;
    try {
      child = spawn(argv[0], argv.slice(1), { cwd, shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    } catch (e) { return resolve({ unavailable: true, error: e.code || e.message, duration_ms: 0 }); }
    const chunks = [];
    let total = 0;
    const hash = crypto.createHash('sha256');
    const onData = (d) => { hash.update(d); total += d.length; if (total <= OUTPUT_CAP_BYTES) chunks.push(d); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    let timedOut = false;
    const killer = setTimeout(() => {
      timedOut = true;
      try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* gone */ } }
    }, timeoutMs);
    child.on('error', (e) => { clearTimeout(killer); resolve({ unavailable: e.code === 'ENOENT' || e.code === 'EACCES', error: e.code || e.message, duration_ms: Date.now() - started }); });
    child.on('close', (code, signal) => {
      clearTimeout(killer);
      resolve({ exit_code: code, signal, timed_out: timedOut, output: Buffer.concat(chunks), output_bytes: total, output_sha256: hash.digest('hex'), truncated: total > OUTPUT_CAP_BYTES, duration_ms: Date.now() - started });
    });
  });
}

/** Run one gate and append its evidence + ledger event. */
async function runGate(root, runDir, { gate_id, task_id = null, run_id = path.basename(runDir) }, { now = Date.now() } = {}) {
  const cfg = loadGates(root);
  const gate = cfg.gates.find((g) => g.id === gate_id);
  if (!gate) throw new L.LedgerError('INVALID_INPUT', `unknown gate: ${gate_id}`);
  if (!cfg.approved) {
    throw new L.LedgerError('APPROVAL_REQUIRED', 'gates.json is not approved (or changed since approval). A human must run: rcode-tools gate approve');
  }
  const cwd = containedCwd(root, gate.cwd);
  const timeoutS = Math.min(Math.max(1, Number(gate.timeout_s) || DEFAULT_TIMEOUT_S), MAX_TIMEOUT_S);
  const headBefore = gitHead(root);
  const dirty = treeDirty(root);
  const attempt = task_id ? (L.foldRun(runDir, { now }).tasks[task_id]?.attempt ?? null) : null;

  const r = await runProcess(gate.argv, cwd, timeoutS * 1000);
  const headAfter = gitHead(root);
  const headStable = headBefore === headAfter;
  const status = r.unavailable ? 'unavailable' : r.timed_out ? 'timeout' : r.exit_code === 0 && !r.signal ? 'passed' : 'failed';
  const valid = headStable && headBefore != null;

  const evDir = path.join(root, '.rcode', 'evidence', run_id);
  fs.mkdirSync(evDir, { recursive: true });
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
  const safe = gate_id.replace(/[^A-Za-z0-9._-]/g, '_');
  let outPath = null;
  if (r.output && r.output.length) {
    outPath = path.join(evDir, `${stamp}-${safe}.out`);
    fs.writeFileSync(outPath, r.output, { flag: 'wx', mode: 0o444 });
  }
  const tail = r.output ? r.output.subarray(Math.max(0, r.output.length - TAIL_BYTES)).toString('utf8') : '';
  const record = {
    schema_version: 1, run_id, task_id, attempt, gate_id, argv: gate.argv, cwd: path.relative(root, cwd) || '.',
    status, exit_code: r.exit_code ?? null, signal: r.signal ?? null, timed_out: !!r.timed_out, error: r.error ?? null,
    git_head: headBefore, git_head_after: headAfter, head_stable: headStable, tree_dirty: dirty,
    output_bytes: r.output_bytes ?? 0, output_sha256: r.output_sha256 ?? null, output_truncated: !!r.truncated,
    output_artifact: outPath ? path.relative(root, outPath) : null, tail, duration_ms: r.duration_ms,
    tool: { node: process.version, platform: process.platform }, gates_sha256: cfg.sha, recorded_at: new Date(now).toISOString(),
    trust: 'same-uid-tamper-evident',
  };
  const evPath = path.join(evDir, `${stamp}-${safe}.json`);
  const body = JSON.stringify(record, null, 2) + '\n';
  fs.writeFileSync(evPath, body, { flag: 'wx', mode: 0o444 });
  const evidence_sha256 = sha256(Buffer.from(body));
  L.appendEvent(runDir, {
    type: 'gate_recorded', task_id, gate_id, status, exit_code: record.exit_code, git_head: headBefore, tree_dirty: dirty,
    attempt, evidence_path: path.relative(root, evPath), evidence_sha256, evidence_valid: valid,
  }, { now });
  return { status, exit_code: record.exit_code, evidence_path: path.relative(root, evPath), evidence_sha256, git_head: headBefore, tree_dirty: dirty, evidence_valid: valid };
}

/** Re-hash an evidence file against the ledger entry. */
function verifyEvidence(root, entry) {
  try {
    const abs = path.join(root, entry.evidence_path);
    const real = fs.realpathSync(abs);
    const evRoot = fs.realpathSync(path.join(root, '.rcode', 'evidence'));
    if (!real.startsWith(evRoot + path.sep)) return { ok: false, reason: 'evidence path escapes .rcode/evidence' };
    const body = fs.readFileSync(real);
    if (sha256(body) !== entry.evidence_sha256) return { ok: false, reason: 'evidence file hash does not match the ledger (tampered)' };
    return { ok: true, record: JSON.parse(body.toString('utf8')) };
  } catch (e) { return { ok: false, reason: `evidence unreadable: ${e.code || e.message}` }; }
}

module.exports = { loadGates, approve, runGate, verifyEvidence, gitHead, treeDirty, gatesPath, approvedPath, sha256 };
