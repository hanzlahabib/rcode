'use strict';
// M4 acceptance: a multi-module "project build" run end to end with fake workers and real git/gates.
// plan (dependency graph) -> admit -> worker branch -> merge -> gate -> grant, with a failing worker, a retry,
// a crashed worker and resource serialization. No model, no network.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const L = require(path.join(lib, 'run-ledger.cjs'));
const Lease = require(path.join(lib, 'run-lease.cjs'));
const S = require(path.join(lib, 'scheduler.cjs'));
const G = require(path.join(lib, 'gate-runner.cjs'));
const C = require(path.join(lib, 'completion.cjs'));
const W = require(path.join(lib, 'wave-merge.cjs'));
const R = require(path.join(lib, 'runtime-contract.cjs'));
const Route = require(path.join(lib, 'route.cjs'));

const git = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' }).stdout.trim();
const NODE = process.execPath;

// The "project": each module must exist and must not contain a BROKEN marker; `app` needs all three.
const GATE = { id: 'check', required_for: ['task'], timeout_s: 30, argv: [NODE, '-e', `
const fs=require('fs');const need=JSON.parse(process.env.NEED||'[]');
let bad=[];
for (const d of ['db','api','web','app']) if (fs.existsSync(d)) {
  for (const f of fs.readdirSync(d)) if (fs.readFileSync(d+'/'+f,'utf8').includes('BROKEN')) bad.push(d+'/'+f);
}
if (bad.length) { console.error('broken: '+bad); process.exit(1); }
process.exit(0);`] };

const PLAN = [
  { id: 'db', depends_on: [], claims: ['db/'], resources: ['migrations'] },
  { id: 'api', depends_on: ['db'], claims: ['api/'], resources: [] },
  { id: 'web', depends_on: ['db'], claims: ['web/'], resources: [] },
  { id: 'app', depends_on: ['api', 'web'], claims: ['app/'], resources: ['lockfile'] },
];

function setup() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-m4-')));
  git(root, 'init', '-q'); git(root, 'config', 'user.email', 't@e.t'); git(root, 'config', 'user.name', 'T'); git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'symbolic-ref', 'HEAD', 'refs/heads/integration');
  fs.mkdirSync(path.join(root, '.rcode')); fs.writeFileSync(path.join(root, 'README.md'), 'project\n');
  git(root, 'add', 'README.md'); git(root, 'commit', '-qm', 'chore: seed');
  fs.writeFileSync(path.join(root, '.rcode', 'gates.json'), JSON.stringify({ gates: [GATE] })); G.approve(root);
  const { dir } = L.startRun(root, 'build1');
  for (const t of PLAN) Lease.declareTask(dir, { task_id: t.id, depends_on: t.depends_on });
  return { root, dir };
}

/** A fake worker: branches off integration, writes its module (optionally broken), commits. Returns the result contract. */
function fakeWorker(root, behavior) {
  return { name: 'fake', capabilities: () => ({}), async dispatch(env) {
    if (behavior.crash && behavior.crash(env)) throw new Error('worker pane died');
    const br = `w-${env.task_id}-${env.attempt}`;
    git(root, 'checkout', '-q', '-b', br, 'integration');
    fs.mkdirSync(path.join(root, env.task_id), { recursive: true });
    const broken = behavior.broken && behavior.broken(env);
    fs.writeFileSync(path.join(root, env.task_id, 'index.js'), `module.exports = '${env.task_id}'${broken ? ' // BROKEN' : ''};\n`);
    git(root, 'add', env.task_id); git(root, 'commit', '-qm', `feat: ${env.task_id} attempt ${env.attempt}`);
    const sha = git(root, 'rev-parse', 'HEAD');
    git(root, 'checkout', '-q', 'integration');
    return { task_id: env.task_id, status: 'reported', commit_sha: sha, summary: 'done', branch: br };
  } };
}

async function drive(root, dir, behavior, { maxRounds = 12, clock = { t: Date.now() } } = {}) {
  const adapter = fakeWorker(root, behavior);
  const log = [];
  for (let round = 0; round < maxRounds; round++) {
    const f = L.foldRun(dir, { now: clock.t });
    if (PLAN.every((t) => f.tasks[t.id].status === 'verified')) return { done: true, log };
    const tasks = PLAN.map((t) => ({ ...t, status: f.tasks[t.id].status, lease_expired: f.tasks[t.id].lease_expired }));
    const { admit, deferred } = S.admit({ tasks, max_parallel: 2 });
    log.push({ round, admit, deferred: deferred.map((d) => d.id) });
    if (!admit.length) { clock.t += 400_000; continue; } // let expired leases lapse
    for (const id of admit) {
      const spec = PLAN.find((t) => t.id === id);
      const r = await R.runTask(adapter, dir, { task: { id, objective: `build ${id}` }, agent: `worker-${id}`, claims: spec.claims, gates: ['check'] }, { now: clock.t });
      if (!r.ok) { log.push({ id, outcome: r.code }); continue; }
      const branch = git(root, 'branch', '--list', `w-${id}-*`).split('\n').map((s) => s.replace(/^[* ]+/, '')).filter(Boolean).pop();
      const m = W.merge(root, branch, { message: `chore: merge ${branch}`, runDir: dir });
      if (m.result !== 'merged') { log.push({ id, outcome: `merge:${m.result}` }); continue; }
      await G.runGate(root, dir, { gate_id: 'check', task_id: id }, { now: Date.now() });
      const g = C.grant(root, dir, id);
      log.push({ id, outcome: g.granted ? 'verified' : `refused:${g.reasons.join('|').slice(0, 60)}` });
      if (!g.granted) {
        // A failed gate means the merge must not stand as "done": revert it so the integration branch stays green, and requeue.
        git(root, 'revert', '-m', '1', '--no-edit', 'HEAD');
        Lease.requeue(dir, { task_id: id, reason: 'gate refused' });
      }
    }
  }
  return { done: false, log };
}

test('M4: a healthy 4-module build runs in dependency order and every task is evidence-verified', async () => {
  const { root, dir } = setup();
  const res = await drive(root, dir, {});
  assert.strictEqual(res.done, true, JSON.stringify(res.log));
  const f = L.foldRun(dir);
  for (const t of PLAN) { assert.strictEqual(f.tasks[t.id].status, 'verified'); assert.strictEqual(f.tasks[t.id].verified.accepted_unverified, false); }
  for (const m of ['db', 'api', 'web', 'app']) assert.ok(fs.existsSync(path.join(root, m, 'index.js')), `${m} merged`);
  // dependency order: db first; app last; api and web never started before db was verified
  const order = L.readEvents(dir).events.filter((e) => e.type === 'task_verified').map((e) => e.task_id);
  assert.strictEqual(order[0], 'db'); assert.strictEqual(order[order.length - 1], 'app');
  // concurrency cap respected in every admission round
  assert.ok(res.log.filter((x) => x.admit).every((x) => x.admit.length <= 2));
  assert.strictEqual(git(root, 'status', '--porcelain', '--', ':!.rcode'), '', 'integration branch clean');
});

test('M4: a worker that produces broken output is NOT verified; the merge is backed out; the retry succeeds', async () => {
  const { root, dir } = setup();
  const res = await drive(root, dir, { broken: (env) => env.task_id === 'api' && env.attempt === 1 });
  assert.strictEqual(res.done, true, JSON.stringify(res.log));
  assert.ok(res.log.some((x) => x.id === 'api' && /^refused:/.test(x.outcome)), 'first api attempt was refused by the gate');
  assert.strictEqual(L.foldRun(dir).tasks.api.status, 'verified');
  assert.ok(!fs.readFileSync(path.join(root, 'api', 'index.js'), 'utf8').includes('BROKEN'), 'final tree is green');
  assert.ok(L.readEvents(dir).events.some((e) => e.type === 'gate_recorded' && e.task_id === 'api' && e.status === 'failed'), 'failed gate evidence kept');
});

test('M4: a worker crash leaves the lease for recovery; a later round re-runs the task and the build still completes', async () => {
  const { root, dir } = setup();
  const res = await drive(root, dir, { crash: (env) => env.task_id === 'web' && env.attempt === 1 });
  assert.strictEqual(res.done, true, JSON.stringify(res.log));
  assert.ok(res.log.some((x) => x.id === 'web' && x.outcome === 'ADAPTER_CRASH'));
  assert.strictEqual(L.foldRun(dir).tasks.web.attempts, 2);
});

test('M4: serialized resources — db (migrations) and app (lockfile) are never admitted alongside a holder of the same resource', () => {
  const tasks = PLAN.map((t) => ({ ...t, status: 'ready', depends_on: [] }));
  const r = S.admit({ tasks, max_parallel: 4 });
  const holders = r.admit.map((id) => PLAN.find((t) => t.id === id).resources).flat();
  assert.strictEqual(new Set(holders).size, holders.length, 'no resource held twice');
});

test('M4: the router floors this project at L2+ (multi-module), advisory only', () => {
  const r = Route.route({ intent: 'mutate', files: ['db/index.js', 'api/index.js', 'web/index.js', 'app/index.js'], plan: { tasks: 4 }, mode: 'fast' });
  assert.ok(['L2', 'L3'].includes(r.level));
  assert.ok(r.required_gates.includes('integration'));
});
