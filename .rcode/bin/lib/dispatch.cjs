'use strict';
/**
 * dispatch.cjs — router-DRIVEN dispatch. route() decides a level; this module turns the level into the behaviour the
 * session must follow, persists it, and is the thing the PreToolUse `task-gate` hook enforces:
 *
 *   L0 direct     no agent, no plan/panel/research, no memory, minimal framework text
 *   L1 focused    inline, task-scoped context, at most ONE agent (a specialist or reviewer), no plan chain
 *   L2 coordinated compact plan (no review panel), lint-only checker, waves by file ownership, bounded agents
 *   L3 deep       full plan + panel + checker, required review, security review when risky, independent verify
 *
 * Mandatory safety is never traded for tokens: required gates come from the level and the verifier is exempt from
 * the spawn cap. Unknown/risky facts floor conservatively; escalation is allowed mid-run and NEVER downgrades;
 * narrowing (unknown scope -> known files) is the only way down, and only if no escalation happened.
 * Pure decisions + one small persisted file (.rcode/dispatch/current.json). Stdlib only; ships to consumer projects.
 */
const fs = require('fs');
const path = require('path');
const { route, LEVELS } = require('./route.cjs');
const { classifyPlanFiles, CLASSIFY_PLAN_ROUTE } = require('./plan-classify.cjs');
const { promptFacts } = require('./prompt-facts.cjs');

const SCHEMA_VERSION = 1;
const TTL_MS = 8 * 3600 * 1000;
const MAX_SPAWNS = { L0: 0, L1: 1, L2: 6, L3: 12 };
const EXEMPT = { L0: [], L1: [], L2: ['rcode-verifier'], L3: ['rcode-verifier', 'rcode-security-auditor'] };

const PLAYBOOK = {
  L0: { discuss: 'skip', research: 'skip', plan: 'skip', plan_panel: false, plan_checker: 'skip', execute: 'inline', review: 'none', verify: 'scope-check' },
  L1: { discuss: 'skip', research: 'skip', plan: 'skip', plan_panel: false, plan_checker: 'skip', execute: 'inline', review: 'conditional', verify: 'targeted-tests' },
  L2: { discuss: 'light', research: 'single-if-unknown', plan: 'compact', plan_panel: false, plan_checker: 'lint-only', execute: 'waves', review: 'conditional', verify: 'gates+integration' },
  L3: { discuss: 'full', research: 'panel', plan: 'full', plan_panel: true, plan_checker: 'spawn', execute: 'waves', review: 'required', verify: 'gates+independent' },
};
const CONTEXT = {
  L0: { framework: 'minimal', memory: 'none', state: 'none' },
  L1: { framework: 'minimal', memory: 'task', state: 'none' },
  L2: { framework: 'standard', memory: 'task+plan', state: 'brief' },
  L3: { framework: 'full', memory: 'task+plan', state: 'brief' },
};

const dispatchPath = (root) => path.join(root, '.rcode', 'dispatch', 'current.json');

/** Turn a route result into the behaviour the session must follow. */
function decide(r, facts = {}) {
  const level = r.level;
  const steps = { ...PLAYBOOK[level] };
  const files = Array.isArray(facts.files) ? facts.files : [];
  const specialist = CLASSIFY_PLAN_ROUTE[classifyPlanFiles(files, facts.description)];
  const securityRisk = (r.risk_signals || []).some((s) => /^risk:(auth|secrets|crypto|payments|guard-installer|infra|migration|destructive)$/.test(s));
  if (level === 'L3' && !securityRisk) steps.security_review = 'if-touched';
  if (level === 'L3' && securityRisk) steps.security_review = 'required';
  if (level === 'L2' && files.length > 3) steps.review = 'required';
  if (level === 'L1' && securityRisk) steps.review = 'required'; // cannot happen via route (risk => L3) but stays explicit
  let allowed;
  if (level === 'L0') allowed = [];
  else if (level === 'L1') allowed = [specialist, 'rcode-reviewer', 'Explore', 'general-purpose'];
  else allowed = '*';
  return {
    level, steps, context: CONTEXT[level], required_gates: r.required_gates,
    agents: { max_spawns: MAX_SPAWNS[level], allowed, exempt: EXEMPT[level], suggested_specialist: level === 'L0' ? null : specialist },
  };
}

function build(input, { sessionId = null, now = Date.now(), previous = null } = {}) {
  const r = route({ ...input, previous_level: previous ? previous.level : input.previous_level });
  const decision = decide(r, input);
  return {
    schema_version: SCHEMA_VERSION, id: `d-${now.toString(36)}`, session_id: sessionId, created_at: new Date(now).toISOString(),
    input, level: r.level, floor: r.floor, confidence: r.confidence, risk_signals: r.risk_signals, reasons: r.reasons,
    decision, spawn_count: previous ? previous.spawn_count : 0, spawns: previous ? previous.spawns : [], history: previous ? previous.history : [],
  };
}

function load(root, { now = Date.now() } = {}) {
  try {
    const s = JSON.parse(fs.readFileSync(dispatchPath(root), 'utf8'));
    if (!s || s.schema_version !== SCHEMA_VERSION || !s.decision) return null;
    if (now - Date.parse(s.created_at) > TTL_MS) return null; // stale: behaves as "no dispatch"
    return s;
  } catch { return null; }
}

function withLock(root, fn) {
  const { withStateLock } = require('./state-io.cjs');
  fs.mkdirSync(path.dirname(dispatchPath(root)), { recursive: true });
  return withStateLock(dispatchPath(root), fn);
}

function save(root, state) {
  const file = dispatchPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

function clear(root) { try { fs.unlinkSync(dispatchPath(root)); return true; } catch { return false; } }

/** Start a fresh dispatch for a new task. `input` is route input, or {prompt} to extract facts from text. */
function start(root, input, opts = {}) {
  const facts = input.prompt != null ? promptFacts(input.prompt) : null;
  const routeInput = facts
    ? { intent: facts.intent, files: facts.files, risk_topics: facts.risk_topics, description: facts.description, mode: input.mode }
    : input;
  return withLock(root, () => { const st = build(routeInput, opts); save(root, st); return st; });
}

/** Mid-run escalation: the level may only rise (route's previous_level floor), history records why. */
function escalate(root, facts, reason, opts = {}) {
  return withLock(root, () => {
    const cur = load(root, opts);
    if (!cur) throw Object.assign(new Error('no active dispatch to escalate'), { code: 'INVALID_INPUT' });
    const merged = { ...cur.input, ...facts };
    if (facts.risk_topics) merged.risk_topics = [...new Set([...(cur.input.risk_topics || []), ...facts.risk_topics])];
    if (facts.files) merged.files = [...new Set([...(cur.input.files || []), ...facts.files])];
    // Escalation can never lower: previous_level is the floor; an explicit level request (`to`) can only raise it.
    const next = build(merged, { ...opts, previous: cur });
    const want = facts.to && LEVELS.includes(facts.to) ? facts.to : null;
    if (want && LEVELS.indexOf(want) > LEVELS.indexOf(next.level)) {
      const forced = build({ ...merged, previous_level: want }, { ...opts, previous: cur });
      Object.assign(next, forced);
    }
    next.id = cur.id;
    next.history = [...cur.history, { ts: new Date(opts.now || Date.now()).toISOString(), from: cur.level, to: next.level, reason: String(reason || 'unspecified').slice(0, 200) }];
    save(root, next);
    return next;
  });
}

/** Narrow unknown scope to known files. Allowed only if the L2 floor came from unknown scope alone and nothing escalated. */
function narrow(root, files, opts = {}) {
  return withLock(root, () => {
    const cur = load(root, opts);
    if (!cur) throw Object.assign(new Error('no active dispatch'), { code: 'INVALID_INPUT' });
    const onlyUnknown = cur.risk_signals.length > 0 && cur.risk_signals.every((s) => s === 'unknown-scope');
    if (cur.history.length > 0 || !onlyUnknown) {
      throw Object.assign(new Error('cannot narrow: the level was raised for a reason other than unknown scope (never silently downgraded)'), { code: 'APPROVAL_REQUIRED' });
    }
    const next = build({ ...cur.input, files }, { ...opts, previous: { ...cur, level: null, spawn_count: cur.spawn_count, spawns: cur.spawns, history: cur.history } });
    next.id = cur.id;
    next.history = [...cur.history, { ts: new Date(opts.now || Date.now()).toISOString(), from: cur.level, to: next.level, reason: 'narrowed unknown scope to known files' }];
    save(root, next);
    return next;
  });
}

/**
 * The enforcement point. Pure: decides whether ONE more agent spawn is within the active dispatch.
 * @returns {{allowed:boolean, reason?:string, level:string}}
 */
function checkSpawn(state, agentType) {
  const d = state.decision; const agent = agentType || 'general-purpose';
  if (d.agents.exempt.includes(agent)) return { allowed: true, level: state.level, exempt: true };
  if (state.spawn_count >= d.agents.max_spawns) {
    return { allowed: false, level: state.level, reason: `dispatch ${state.level} allows ${d.agents.max_spawns} agent spawn${d.agents.max_spawns === 1 ? '' : 's'} (${state.spawn_count} used)${d.agents.max_spawns === 0 ? ': do this work directly in this session' : ''}` };
  }
  if (d.agents.allowed !== '*' && !d.agents.allowed.includes(agent)) {
    return { allowed: false, level: state.level, reason: `dispatch ${state.level} only allows these agents: ${d.agents.allowed.join(', ')}` };
  }
  return { allowed: true, level: state.level };
}

/** Atomically check AND count one spawn (parallel Task calls must not race past the cap). */
function admitSpawn(root, agentType, opts = {}) {
  return withLock(root, () => {
    const st = load(root, opts);
    if (!st) return { allowed: true, level: null, note: 'no active dispatch' };
    const v = checkSpawn(st, agentType);
    if (v.allowed && !v.exempt) { st.spawn_count += 1; st.spawns.push({ agent: agentType || 'general-purpose', ts: new Date(opts.now || Date.now()).toISOString() }); save(root, st); }
    return v;
  });
}

/** The short text injected into the session. L0 injects NOTHING (zero framework overhead for trivial work). */
function injection(state) {
  const { level, decision: d } = state;
  if (level === 'L0') return '';
  const esc = 'If scope or risk grows: node .rcode/bin/rcode-tools.cjs dispatch escalate --reason "<why>".';
  if (level === 'L1') return `rcode dispatch L1 (focused): do this directly in this session: no plan, panel or research. At most 1 agent spawn (${d.agents.suggested_specialist} or rcode-reviewer). Verify: ${d.steps.verify}. ${esc}`;
  if (level === 'L2') return `rcode dispatch L2 (coordinated): compact plan (no review panel), lint-only plan check, execute by waves with file ownership, up to ${d.agents.max_spawns} agents, review ${d.steps.review}, verify ${d.steps.verify}. ${esc}`;
  return `rcode dispatch L3 (deep) because ${String(state.reasons.find((x) => x.startsWith('L3:')) || state.reasons[0] || 'risk').replace(/^L\d: /, '')}: full plan + review panel + plan check, required review${d.steps.security_review === 'required' ? ' and security review' : ''}, independent verification, up to ${d.agents.max_spawns} agents. Mandatory gates: ${d.required_gates.join(', ')}.`;
}

module.exports = { start, escalate, narrow, load, save, clear, checkSpawn, admitSpawn, injection, decide, build, dispatchPath, PLAYBOOK, MAX_SPAWNS, TTL_MS };
