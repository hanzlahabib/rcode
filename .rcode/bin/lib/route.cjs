'use strict';
/**
 * route.cjs — deterministic execution router (advisory). A PURE function over
 * known facts: it never executes, reads files, or calls a model.
 *
 *   floor   = what the task's risk REQUIRES (path/keyword table, change shape,
 *             scope, failures, trust). Independent of mode and budget.
 *   level   = max(floor, requested-mode effect, previous level). A mode can raise
 *             the level (deep) or trim OPTIONAL steps (fast / low budget); it can
 *             never lower the floor or remove a required gate.
 *   unknown input => conservative. Any internal error => fail closed (L3).
 *
 * Thresholds (1-3 / 4-10 / >10 files) are starting hypotheses, not measured truths.
 * Stdlib only; ships to consumer projects.
 */

const LEVELS = ['L0', 'L1', 'L2', 'L3'];
const lv = (l) => LEVELS.indexOf(l);
const maxLevel = (a, b) => (lv(a) >= lv(b) ? a : b);

// Whole path SEGMENT / token matching (never substrings: `build` must not match `ui`, `rapid` not `api`).
const tok = (name) => new RegExp(`(?:^|[\\/_.\\-])(?:${name})(?:s)?(?:[\\/_.\\-]|$)`, 'i');
const RISK_PATHS = [
  { id: 'auth', level: 'L3', re: tok('auth|authn|authz|login|logout|oauth|jwt|rbac|permission|session|passport') },
  { id: 'secrets', level: 'L3', re: /(?:^|\/)(?:\.env(?:\.[\w-]+)?|secrets?|credentials?|[\w.-]+\.(?:pem|key|p12)|id_rsa)(?:\/|$)/i },
  { id: 'crypto', level: 'L3', re: tok('crypto|encrypt|decrypt|signing|cipher|hmac') },
  { id: 'payments', level: 'L3', re: tok('payment|billing|stripe|checkout|invoice|paypal|subscription') },
  { id: 'migration', level: 'L3', re: /(?:^|\/)(?:migrations?|prisma\/schema\.prisma|[\w.-]+\.sql)(?:\/|$)/i },
  { id: 'infra', level: 'L3', re: /(?:^|\/)(?:terraform|k8s|helm|\.github\/workflows|Dockerfile|docker-compose[\w.-]*\.ya?ml|vercel\.json|nginx[\w.-]*\.conf|[\w.-]+\.tf)(?:\/|$)/i },
  { id: 'guard-installer', level: 'L3', re: /(?:^|\/)(?:rcode-hooks\.cjs|bash-guard[\w.-]*|\.claude\/settings[\w.-]*\.json|cli\/install[\w.-]*|\.rcode\/(?:approvals|evidence|runs)\/|\.rcode\/gates(?:\.approved|\.json)|push-approval[\w.-]*|bash-policy[\w.-]*)/i },
  { id: 'dependencies', level: 'L2', re: /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock|requirements[\w.-]*\.txt|poetry\.lock|go\.(?:mod|sum)|Cargo\.(?:toml|lock)|Gemfile(?:\.lock)?)$/i },
];
const DOC_EXT = /\.(?:md|mdx|txt|rst|adoc)$/i;
const RISK_WORDS = /\b(?:auth\w*|password|secret|token|credential\w*|payment\w*|migrat\w+|encrypt\w*|crypto\w*|deploy\w*|production|drop\s+table|rm\s+-rf|permission\w*)\b/i;

const GATES = {
  L0: ['scope'],
  L1: ['scope', 'tests:relevant'],
  L2: ['scope', 'tests:relevant', 'integration', 'review'],
  L3: ['scope', 'tests:relevant', 'integration', 'review', 'security-review', 'owner-approval'],
};
const OPTIONAL = {
  L0: [],
  L1: ['second-reviewer'],
  L2: ['dependency-plan', 'specialist:domain', 'second-reviewer'],
  L3: ['dependency-plan', 'specialist:domain', 'specialist:security', 'independent-review', 'rollback-plan'],
};
const CONTEXT = { L0: 'minimal', L1: 'task-scoped', L2: 'task-scoped+plan', L3: 'full-engineering' };
const MAX_AGENTS = { L0: 0, L1: 1, L2: 4, L3: 8 };

function normPath(p) { return String(p).replace(/\\/g, '/').replace(/^\.\//, ''); }

/**
 * @param {object} input
 * @param {'read'|'mutate'|'unknown'} [input.intent]
 * @param {'auto'|'fast'|'balanced'|'deep'} [input.mode]
 * @param {string[]|null} [input.files]            explicit/observed target files; null/undefined = unknown
 * @param {string} [input.description]
 * @param {{lockfile?:boolean, deps?:boolean, migration?:boolean, deleted_tests?:boolean, weakened_assertions?:boolean}} [input.change]
 * @param {number} [input.previous_failures]
 * @param {boolean} [input.trusted]                 default true
 * @param {boolean} [input.gates_available]         default true
 * @param {number} [input.budget_tokens]            only trims OPTIONAL steps
 * @param {{tasks?:number, phases?:number}|null} [input.plan]
 * @param {string[]} [input.risk_topics]            topics named in the task text (auth, payments, migration, ...)
 * @param {string} [input.previous_level]           never silently downgrade
 */
function routeUnsafe(input) {
  const i = input || {};
  const mode = ['auto', 'fast', 'balanced', 'deep'].includes(i.mode) ? i.mode : 'auto';
  const intent = ['read', 'mutate', 'unknown'].includes(i.intent) ? i.intent : 'unknown';
  const files = Array.isArray(i.files) ? i.files.map(normPath) : null;
  const change = i.change || {};
  const reasons = [];
  const signals = [];
  let floor = 'L0';
  let confidence = 'high';
  const raise = (to, why) => { if (lv(to) > lv(floor)) floor = to; reasons.push(`${to}: ${why}`); };

  // Trust and scope.
  if (i.trusted === false) { raise('L2', 'untrusted project: nothing executes without explicit trust'); signals.push('untrusted-project'); }
  if (intent === 'read') {
    if (files && files.some((f) => RISK_PATHS.some((r) => r.re.test(f)))) signals.push('read-touches-sensitive-path');
    reasons.push('L0: read-only question');
  } else if (files == null || files.length === 0) {
    confidence = 'low';
    if (intent === 'mutate') raise('L2', 'unknown file scope for a mutation: conservative until narrowed'); else raise('L1', 'unknown task shape: explore first');
    signals.push('unknown-scope');
  }

  // Path risk (applies to mutations; reads only flag).
  if (files && intent !== 'read') {
    const hit = new Set();
    for (const f of files) for (const r of RISK_PATHS) if (r.re.test(f)) { hit.add(r.id); raise(r.level, `${r.id} path: ${f}`); }
    signals.push(...[...hit].map((h) => `risk:${h}`));
    const docsOnly = files.length > 0 && files.every((f) => DOC_EXT.test(f));
    const code = files.filter((f) => !DOC_EXT.test(f));
    if (docsOnly && hit.size === 0) {
      if (files.length <= 3) { reasons.push('L0: documentation-only change (<=3 files)'); }
      else raise('L1', 'documentation-only change across many files');
      if (RISK_WORDS.test(i.description || '')) raise('L1', 'docs change mentions a risky topic (conservative; no path evidence of risk)');
    } else if (code.length > 0) {
      const dirs = new Set(code.map((f) => f.split('/').slice(0, 2).join('/')));
      if (code.length >= 11 || dirs.size > 4) raise('L3', `wide scope: ${code.length} files across ${dirs.size} areas (hypothesis threshold)`);
      else if (code.length >= 4 || dirs.size > 2) raise('L2', `multi-file scope: ${code.length} files across ${dirs.size} areas`);
      else raise('L1', `focused scope: ${code.length} file(s)`);
    }
  }

  // Risk topics named in the task text itself (no file path needed): a mutation about auth/payments/migrations/
  // secrets/crypto/infra/destructive operations floors at L3. A read-only question only records a signal.
  const topics = Array.isArray(i.risk_topics) ? [...new Set(i.risk_topics.map(String))] : [];
  if (topics.length) {
    if (intent === 'read') signals.push('read-mentions-risk-topic');
    else for (const t of topics) { raise('L3', `risk topic in the task: ${t}`); signals.push(`risk:${t}`); }
  }

  // Change shape.
  if (change.migration) raise('L3', 'schema/data migration');
  if (change.lockfile || change.deps) raise('L2', 'dependency or lockfile change');
  if (change.deleted_tests) { raise('L3', 'tests deleted'); signals.push('tests-deleted'); }
  if (change.weakened_assertions) { raise('L3', 'assertions weakened'); signals.push('assertions-weakened'); }

  // Plan shape.
  if (i.plan) {
    const t = Number(i.plan.tasks) || 0; const ph = Number(i.plan.phases) || 0;
    if (ph > 1 || t > 10) raise('L3', `multi-phase / large plan (${ph} phases, ${t} tasks)`);
    else if (t >= 3) raise('L2', `${t}-task plan`);
  }

  // Failures.
  const failures = Number(i.previous_failures) || 0;
  if (failures >= 3) raise('L3', `${failures} prior failures`);
  else if (failures >= 1) raise(lv(floor) < 1 ? 'L1' : LEVELS[Math.min(3, lv(floor) + 1)], `${failures} prior failure(s): escalate one level`);

  // Mode preference (never lowers the floor).
  let level = floor;
  if (mode === 'deep' && intent !== 'read') { level = LEVELS[Math.min(3, Math.max(lv(floor) + 1, 2))]; reasons.push(`${level}: deep mode raises the level`); }
  if (i.previous_level && lv(i.previous_level) > lv(level)) { level = i.previous_level; reasons.push(`${level}: never silently downgraded from the previous level`); }

  // Optional steps are the ONLY thing mode and budget trim; gates are fixed by level.
  let optional = OPTIONAL[level].slice();
  if (mode === 'fast') optional = [];
  if (typeof i.budget_tokens === 'number' && i.budget_tokens < 20000) optional = optional.filter((s) => s.startsWith('specialist:security') || s === 'independent-review');
  const gates = GATES[level].slice();
  const gatesRunnable = i.gates_available !== false;
  if (!gatesRunnable) signals.push('no-gates-available');

  return {
    level, floor, requested_mode: mode, confidence,
    reasons, risk_signals: [...new Set(signals)],
    required_gates: gates, gates_runnable: gatesRunnable,
    optional_steps: optional, context_profile: CONTEXT[level],
    caps: { max_agents: MAX_AGENTS[level] },
    escalation: 'Re-route after discovery or the diff; the level may rise on new risk paths, dependency/migration changes, unexpected files, test deletion, repeated failures; it never drops silently.',
    advisory: true,
  };
}

/** Fail closed: any error or malformed input routes to L3 with the reason. */
function failClosed(why) {
  return {
    level: 'L3', floor: 'L3', requested_mode: 'auto', confidence: 'low', reasons: [`L3: router error, failing closed (${String(why).slice(0, 80)})`],
    risk_signals: ['router-error'], required_gates: GATES.L3.slice(), gates_runnable: false, optional_steps: [], context_profile: CONTEXT.L3,
    caps: { max_agents: MAX_AGENTS.L3 }, escalation: 'Fix the input and re-route.', advisory: true,
  };
}

function route(input) {
  try { return routeUnsafe(input); } catch (e) {
    return {
      level: 'L3', floor: 'L3', requested_mode: 'auto', confidence: 'low', reasons: [`L3: router error, failing closed (${String(e && e.message).slice(0, 80)})`],
      risk_signals: ['router-error'], required_gates: GATES.L3.slice(), gates_runnable: false, optional_steps: [], context_profile: CONTEXT.L3,
      caps: { max_agents: MAX_AGENTS.L3 }, escalation: 'Fix the input and re-route.', advisory: true,
    };
  }
}

module.exports = { route, failClosed, LEVELS, GATES, OPTIONAL };
