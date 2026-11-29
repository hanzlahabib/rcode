'use strict';
// Router-DRIVEN dispatch: the level decides what the session may do, and the hooks enforce it with real processes.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const D = require(path.join(lib, 'dispatch.cjs'));
const { promptFacts } = require(path.join(lib, 'prompt-facts.cjs'));
const HOOKS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-hooks.cjs');
const TOOLS = path.join(__dirname, '..', 'rcode', 'bin', 'rcode-tools.cjs');

const project = (cfg) => { const r = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-dp-'))); fs.mkdirSync(path.join(r, '.rcode')); if (cfg) fs.writeFileSync(path.join(r, '.rcode', 'config.yaml'), cfg); return r; };
const hook = (root, sub, input) => spawnSync(process.execPath, [HOOKS, sub], { cwd: root, input: JSON.stringify(input), encoding: 'utf8' });
const prompt = (root, text, extra = {}) => hook(root, 'prompt-router', { prompt: text, hook_event_name: 'UserPromptSubmit', ...extra });
const spawnTask = (root, type = 'rcode-executor') => hook(root, 'task-gate', { tool_name: 'Task', tool_input: { subagent_type: type, prompt: 'x' } });
const ctx = (r) => { try { return JSON.parse(r.stdout).hookSpecificOutput.additionalContext; } catch { return ''; } };
const active = (root) => D.load(root);

const FIXTURES = {
  L0: ['fix the typo in README.md', 'explain how the auth middleware works', 'what does scripts/build.cjs do?', 'update the changelog in CHANGELOG.md', 'where is the retry logic?'],
  L1: ['rename foo to bar in src/util/format.ts', 'fix the null check in src/lib/parse.ts', 'add a unit test to test/format.test.js'],
  L2: ['add pagination to the users list', 'refactor the settings screen to use the new store', 'build a CSV export feature'],
  L3: ['implement stripe checkout', 'add a login flow with password reset', 'migrate the users table to add a tenant column', 'rotate the api key and update the production deploy'],
};

for (const [level, prompts] of Object.entries(FIXTURES)) {
  for (const p of prompts) {
    test(`${level}: "${p}"`, () => {
      const root = project(); D.start(root, { prompt: p });
      assert.strictEqual(active(root).level, level, JSON.stringify(active(root).reasons));
    });
  }
}

test('prompt facts: continuations are recognised and never reset a dispatch', () => {
  for (const p of ['yes', 'go ahead', 'ok', 'continue', 'thanks', 'haan']) assert.strictEqual(promptFacts(p).followup, true, p);
  for (const p of ['fix the typo in README.md', 'add pagination to the users list']) assert.strictEqual(promptFacts(p).followup, false, p);
});

// ---- the point of the exercise: the level changes how many agents actually get through ------------------------------
test('BEHAVIOUR: a naive 12-agent ceremony is gated to 0 / 1 / 6 / 12 spawns by L0 / L1 / L2 / L3 (real task-gate hook)', () => {
  const expected = { L0: 0, L1: 1, L2: 6, L3: 12 };
  const probe = { L0: 'fix the typo in README.md', L1: 'rename foo to bar in src/util/format.ts', L2: 'add pagination to the users list', L3: 'implement stripe checkout' };
  const admitted = {};
  for (const [level, p] of Object.entries(probe)) {
    const root = project(); prompt(root, p);
    assert.strictEqual(active(root).level, level);
    let ok = 0;
    for (let i = 0; i < 12; i++) if (spawnTask(root, i === 0 && level === 'L1' ? active(root).decision.agents.suggested_specialist : 'rcode-executor').status === 0) ok++;
    admitted[level] = ok;
  }
  assert.deepStrictEqual(admitted, expected);
});

test('L0: the very first agent spawn is blocked with a message telling the session to work directly', () => {
  const root = project(); prompt(root, 'fix the typo in README.md');
  const r = spawnTask(root);
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /BLOCKED by rcode task-gate: dispatch L0 allows 0 agent spawns/);
  assert.match(r.stderr, /directly in this session/);
});

test('L0 injects NOTHING into the session and writes no state beyond the dispatch file', () => {
  const root = project();
  const r = prompt(root, 'fix the typo in README.md');
  assert.strictEqual(r.status, 0); assert.strictEqual(r.stdout.trim(), '', 'zero framework text for a trivial task');
  assert.deepStrictEqual(fs.readdirSync(path.join(root, '.rcode')).sort(), ['config.yaml'].filter((f) => fs.existsSync(path.join(root, '.rcode', f))).concat(['dispatch']).sort());
});

test('L1 allows exactly one agent and only a suggested/reviewer/explore agent', () => {
  const root = project(); prompt(root, 'rename foo to bar in src/util/format.ts');
  assert.strictEqual(spawnTask(root, 'rcode-waleed').status, 2, 'an architect is not on the L1 list');
  assert.strictEqual(spawnTask(root, 'rcode-reviewer').status, 0);
  assert.strictEqual(spawnTask(root, 'rcode-reviewer').status, 2, 'the single L1 spawn is used');
  assert.match(ctx(prompt(project(), 'rename foo to bar in src/util/format.ts')), /^rcode dispatch L1 \(focused\)/);
});

test('required verification is never starved by the cap: the verifier is exempt at L2/L3', () => {
  const root = project(); prompt(root, 'add pagination to the users list');
  for (let i = 0; i < 6; i++) assert.strictEqual(spawnTask(root).status, 0);
  assert.strictEqual(spawnTask(root, 'rcode-executor').status, 2, 'cap reached');
  assert.strictEqual(spawnTask(root, 'rcode-verifier').status, 0, 'verifier still runs');
  assert.strictEqual(active(root).spawn_count, 6, 'exempt spawns are not counted');
});

test('parallel Task calls cannot race past the cap (20 concurrent hooks, cap 6)', async () => {
  const root = project(); prompt(root, 'add pagination to the users list');
  const one = () => new Promise((res) => { const p = spawn(process.execPath, [HOOKS, 'task-gate'], { cwd: root }); p.stdin.end(JSON.stringify({ tool_name: 'Task', tool_input: { subagent_type: 'rcode-executor' } })); p.on('close', res); });
  const codes = await Promise.all(Array.from({ length: 20 }, one));
  assert.strictEqual(codes.filter((c) => c === 0).length, 6);
  assert.strictEqual(codes.filter((c) => c === 2).length, 14);
  assert.strictEqual(active(root).spawn_count, 6);
});

test('escalation raises the level mid-run and keeps the spawn count; it can never lower it', () => {
  const root = project(); prompt(root, 'rename foo to bar in src/util/format.ts');
  assert.strictEqual(spawnTask(root, 'rcode-reviewer').status, 0);
  const st = D.escalate(root, { risk_topics: ['auth'] }, 'turned out to touch the login flow');
  assert.strictEqual(st.level, 'L3'); assert.strictEqual(st.spawn_count, 1); assert.strictEqual(st.history.length, 1);
  assert.strictEqual(spawnTask(root, 'rcode-waleed').status, 0, 'L3 budget now applies');
  // an escalation request with less risk cannot lower it
  const again = D.escalate(root, { files: ['README.md'] }, 'looks small again');
  assert.strictEqual(again.level, 'L3');
  assert.ok(['L2', 'L3'].includes(D.escalate(root, { to: 'L2' }, 'try to lower').level) && D.load(root).level === 'L3');
});

test('narrowing: unknown scope can be narrowed to known files; a raised level cannot', () => {
  const a = project(); D.start(a, { prompt: 'add pagination to the users list' });
  assert.strictEqual(D.load(a).level, 'L2');
  assert.strictEqual(D.narrow(a, ['src/ui/UserList.tsx']).level, 'L1');
  const b = project(); D.start(b, { prompt: 'implement stripe checkout' });
  assert.throws(() => D.narrow(b, ['README.md']), /never silently downgraded/);
  const c = project(); D.start(c, { prompt: 'add pagination to the users list' }); D.escalate(c, { risk_topics: ['auth'] }, 'x');
  assert.throws(() => D.narrow(c, ['README.md']), /never silently downgraded/);
});

test('a bare continuation keeps the active dispatch and spawn count', () => {
  const root = project(); prompt(root, 'add pagination to the users list'); spawnTask(root);
  assert.strictEqual(prompt(root, 'yes go ahead').stdout.trim(), '');
  assert.strictEqual(active(root).spawn_count, 1); assert.strictEqual(active(root).level, 'L2');
  prompt(root, 'now fix the typo in README.md');
  assert.strictEqual(active(root).level, 'L0', 'a NEW task starts a new dispatch');
  assert.strictEqual(active(root).spawn_count, 0);
});

test('an explicit /rcode-* workflow clears the gate: the user chose the ceremony', () => {
  const root = project(); prompt(root, 'fix the typo in README.md');
  assert.strictEqual(spawnTask(root).status, 2);
  prompt(root, '/rcode-execute 3');
  assert.strictEqual(active(root), null);
  assert.strictEqual(spawnTask(root).status, 0);
});

test('rollback: hooks.dispatch: off creates no dispatch and the gate allows everything', () => {
  const root = project('hooks:\n  dispatch: off\n');
  prompt(root, 'fix the typo in README.md');
  assert.strictEqual(active(root), null);
  assert.strictEqual(spawnTask(root).status, 0);
});

test('fail-open: corrupt state, stale state, non-Task tools and no dispatch never block', () => {
  const root = project(); prompt(root, 'fix the typo in README.md');
  assert.strictEqual(hook(root, 'task-gate', { tool_name: 'Bash', tool_input: { command: 'ls' } }).status, 0, 'only Task/Agent are gated');
  fs.writeFileSync(D.dispatchPath(root), '{corrupt');
  assert.strictEqual(spawnTask(root).status, 0, 'corrupt file => allow');
  const st = D.build({ intent: 'read' }, { now: Date.now() - D.TTL_MS - 1000 }); D.save(root, st);
  assert.strictEqual(spawnTask(root).status, 0, 'stale (>8h) dispatch => allow');
  assert.strictEqual(spawnTask(project()).status, 0, 'no dispatch at all => allow');
});

test('P1-07: task-gate blocks Task when active run wall_ms budget is already exceeded', () => {
  const L = require(path.join(lib, 'run-ledger.cjs'));
  const Lease = require(path.join(lib, 'run-lease.cjs'));
  const root = project();
  // No dispatch → spawn would normally be allowed; wall budget alone must block.
  const { dir } = L.startRun(root, 'r-wall-hook');
  const started = L.foldRun(dir).run.started_at;
  // Rewrite started_at into the past by appending is not supported; instead write a
  // tiny max_wall_ms and sleep past it, or mutate events file started ts.
  const eventsPath = L.eventsPath(dir);
  const raw = fs.readFileSync(eventsPath, 'utf8');
  const past = new Date(Date.now() - 60_000).toISOString();
  fs.writeFileSync(eventsPath, raw.replace(started, past));
  Lease.writeBudget(dir, { max_wall_ms: 1_000 });
  const r = spawnTask(root);
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /wall_ms budget exceeded/);
});

test('the old "use an rcode workflow" nag is gone for trivial work, kept for L2+, and a suppressed nag never burns the once-per-intent dedupe', () => {
  // Same session (same parent pid) for both prompts: the trivial one must not mark the `debug` intent as already shown.
  const trivial = prompt(project(), 'debug this typo in README.md');
  assert.strictEqual(ctx(trivial), '', 'L0: nothing injected, no workflow nag');
  const big = ctx(prompt(project(), 'debug this: the users list is slow after the last release'));
  assert.match(big, /rcode dispatch L2/);
  assert.match(big, /\/rcode-debug for this debug task/, 'the workflow advisory still appears when the level warrants it');
});

test('CLI: dispatch start/status/escalate/narrow/clear return structured output and exit non-zero on refusal', () => {
  const root = project();
  const run = (...a) => { const r = spawnSync(process.execPath, [TOOLS, 'dispatch', ...a], { env: { ...process.env, RCODE_PROJECT_ROOT: root }, encoding: 'utf8' }); return { code: r.status, j: JSON.parse(r.stdout) }; };
  const s = run('start', '--prompt', 'add pagination to the users list');
  assert.strictEqual(s.j.level, 'L2'); assert.strictEqual(s.j.steps.plan_panel, false); assert.strictEqual(s.j.steps.plan_checker, 'lint-only');
  assert.strictEqual(run('status').j.active, true);
  assert.strictEqual(run('narrow', '--files', 'src/a.ts').j.level, 'L1');
  const e = run('escalate', '--reason', 'found auth', '--topics', 'auth');
  assert.strictEqual(e.j.level, 'L3');
  const refused = run('narrow', '--files', 'src/a.ts'); assert.strictEqual(refused.code, 1); assert.strictEqual(refused.j.ok, false);
  assert.strictEqual(run('clear').j.cleared, true); assert.strictEqual(run('status').j.active, false);
});

test('the playbook gives each level the right ceremony (plan chain, panel, review) and mandatory gates grow with risk', () => {
  const P = D.PLAYBOOK;
  assert.deepStrictEqual([P.L0.plan, P.L1.plan, P.L2.plan, P.L3.plan], ['skip', 'skip', 'compact', 'full']);
  assert.deepStrictEqual([P.L0.plan_panel, P.L1.plan_panel, P.L2.plan_panel, P.L3.plan_panel], [false, false, false, true]);
  assert.deepStrictEqual([P.L2.plan_checker, P.L3.plan_checker], ['lint-only', 'spawn']);
  assert.strictEqual(P.L3.review, 'required');
  const g = (p) => { const r = project(); D.start(r, { prompt: p }); return D.load(r).decision.required_gates.length; };
  assert.ok(g('fix the typo in README.md') < g('rename foo to bar in src/util/format.ts'));
  assert.ok(g('rename foo to bar in src/util/format.ts') < g('add pagination to the users list'));
  assert.ok(g('add pagination to the users list') < g('implement stripe checkout'));
});

test('injections stay short (the dispatch itself must not become the overhead it removes)', () => {
  for (const p of ['rename foo to bar in src/util/format.ts', 'add pagination to the users list', 'implement stripe checkout']) {
    const root = project(); D.start(root, { prompt: p });
    assert.ok(D.injection(D.load(root)).length < 600, p);
  }
});

test('prompt_nudge: off silences the dispatch TEXT but the spawn gate still enforces', () => {
  const root = project('prompt_nudge: off\n');
  const r = prompt(root, 'add pagination to the users list');
  assert.strictEqual(r.stdout.trim(), '', 'no injected text when the user turned nudges off');
  assert.strictEqual(active(root).level, 'L2', 'the dispatch is still computed and recorded');
  const bad = project('prompt_nudge: off\n'); prompt(bad, 'fix the typo in README.md');
  assert.strictEqual(spawnTask(bad).status, 2, 'and L0 still blocks spawns');
});

test('the same task at the same level is announced once, not on every repeat', () => {
  const root = project();
  assert.match(ctx(prompt(root, 'add pagination to the users list')), /rcode dispatch L2/);
  assert.strictEqual(prompt(root, 'add pagination to the users list').stdout.trim(), '');
  assert.match(ctx(prompt(root, 'build a CSV export feature')), /rcode dispatch L2/, 'a different task is announced');
});

test('the plan workflow obeys the dispatch: panel and checker are skipped below L3 and run at L3 or when the user typed /rcode-plan', () => {
  const R = path.join(__dirname, '..', 'rcode', 'workflows', 'plan', 'steps');
  const panel = fs.readFileSync(path.join(R, '05-planner-return-panel.md'), 'utf8');
  const checker = fs.readFileSync(path.join(R, '06-checker-revision.md'), 'utf8');
  assert.match(panel, /rcode-tools\.cjs" dispatch status/);
  assert.match(panel, /`steps\.plan_panel` is `false` \(levels L0-L2\), SKIP this whole step/);
  assert.match(panel, /explicit `\/rcode-plan` typed by the user clears the dispatch/);
  assert.match(checker, /`steps\.plan_checker` is `lint-only` \(L2\)/);
  // the values the workflow keys on are exactly what the engine emits
  assert.strictEqual(D.PLAYBOOK.L2.plan_panel, false); assert.strictEqual(D.PLAYBOOK.L3.plan_panel, true);
  assert.strictEqual(D.PLAYBOOK.L2.plan_checker, 'lint-only'); assert.strictEqual(D.PLAYBOOK.L3.plan_checker, 'spawn');
});

test('execute-waves and do obey the dispatch: inline at L0/L1, waves at L2+, small tasks are never routed to a heavier command', () => {
  const W = path.join(__dirname, '..', 'rcode', 'workflows');
  const waves = fs.readFileSync(path.join(W, 'execute-waves.md'), 'utf8');
  const doWf = fs.readFileSync(path.join(W, 'do.md'), 'utf8');
  assert.match(waves, /`steps\.execute` is `inline` \(L0\/L1\): do NOT spawn executors/);
  assert.match(waves, /never exceed `max_spawns` agents in total/);
  assert.match(doWf, /dispatch start --prompt "\$QUESTION"/);
  assert.match(doWf, /L0 or L1, do NOT route to an rcode command/);
  assert.deepStrictEqual([D.PLAYBOOK.L0.execute, D.PLAYBOOK.L1.execute, D.PLAYBOOK.L2.execute, D.PLAYBOOK.L3.execute], ['inline', 'inline', 'waves', 'waves']);
});
