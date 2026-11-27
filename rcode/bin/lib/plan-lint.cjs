'use strict';
/**
 * plan-lint.cjs — OPT-12: deterministic SPRINT.md / PLAN.md lint for one phase directory. These checks used to
 * be an LLM-skippable prose gate in the sprint-checker; they are mechanical, so they run in code.
 *
 * Errors (ok:false): PL-001 no plan id · PL-002 incomplete/duplicate/misprefixed task · PL-003 dependency cycle or
 * self-dependency · PL-004 explicit wave not after a dependency's wave · PL-005 aggregator not depending on the
 * other plans · PL-006 file-claim collision between plans that could run in parallel.
 * Warnings: PW-001 depends_on names no plan in this phase (treated as external) · PW-002 empty files_modified ·
 * PW-003 no must_haves · PW-004 legacy story format (no <task> blocks; not linted at task level).
 * Read-only. Stdlib only; ships to consumer projects.
 */
const fs = require('fs');
const path = require('path');
const S = require('./scheduler.cjs');

const PLAN_FILE = /(?:^|-)(?:SPRINT|PLAN)\.md$/i;
const PLACEHOLDER = /\{[^{}\n]{1,60}\}/;

function frontmatterBlock(text) {
  const t = text.replace(/\r\n/g, '\n');
  if (!t.startsWith('---\n')) return '';
  const end = t.indexOf('\n---', 4);
  return end === -1 ? '' : t.slice(4, end);
}

function scalar(block, key) {
  const m = block.match(new RegExp(`^${key}\\s*:\\s*(.*)$`, 'm'));
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
}

function list(block, key) {
  const lines = block.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(new RegExp(`^${key}\\s*:\\s*(.*)$`));
    if (!m) continue;
    const inline = m[1].trim();
    if (inline.startsWith('[')) return inline.replace(/^\[|\]$/g, '').split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    if (inline) return inline.split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    const out = [];
    for (let j = i + 1; j < lines.length; j++) { const lm = lines[j].match(/^\s+-\s+(.*)$/); if (!lm) break; out.push(lm[1].trim().replace(/^["']|["']$/g, '')); }
    return out;
  }
  return [];
}

function hasMustHaves(block) {
  const m = block.match(/^must_haves\s*:\s*$/m);
  if (!m) return false;
  const after = block.slice(m.index + m[0].length).split('\n');
  return after.some((l) => /^\s+\w+\s*:\s*\S/.test(l) || /^\s+-\s+\S/.test(l));
}

function parseTasks(body) {
  const tasks = [];
  for (const m of body.matchAll(/<task\s+([^>]*)>([\s\S]*?)<\/task>/g)) {
    const attrs = Object.fromEntries([...m[1].matchAll(/(\w+)\s*=\s*"([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const inner = m[2];
    const tag = (name) => { const t = inner.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)); return t ? t[1].trim() : ''; };
    const verify = tag('verify');
    const auto = (verify.match(/<automated>([\s\S]*?)<\/automated>/) || [])[1];
    tasks.push({ id: attrs.id || '', title: attrs.title || tag('title'), files: tag('files'), action: tag('action'), automated: (auto || '').trim(), done: tag('done') });
  }
  return tasks;
}

function readPlans(dir) {
  const plans = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (PLAN_FILE.test(e.name)) plans.push(p); } };
  walk(dir);
  return plans.sort().map((file) => {
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const fm = frontmatterBlock(text);
    const body = text.slice(fm ? text.indexOf('\n---', 4) + 4 : 0);
    return {
      file: path.basename(file), id: scalar(fm, 'sprint') || scalar(fm, 'plan') || '', deps: list(fm, 'depends_on'), files: list(fm, 'files_modified'),
      wave: scalar(fm, 'wave'), aggregator: /^(?:true|yes)$/i.test(scalar(fm, 'aggregator') || ''), mustHaves: hasMustHaves(fm), tasks: parseTasks(body), hasStories: /^###\s+Story\b/m.test(body),
    };
  });
}

function lintPhaseDir(dir) {
  const errors = []; const warnings = [];
  const err = (rule, plan, message) => errors.push({ rule, plan, message });
  const warn = (rule, plan, message) => warnings.push({ rule, plan, message });
  const plans = readPlans(dir);
  if (plans.length === 0) return { ok: false, errors: [{ rule: 'PL-000', plan: null, message: `no SPRINT/PLAN files under ${dir}` }], warnings, plans_checked: 0 };

  const ids = new Set();
  for (const p of plans) {
    if (!p.id) { err('PL-001', p.file, 'frontmatter has no sprint/plan id'); continue; }
    ids.add(p.id);
  }
  for (const p of plans) {
    const who = p.id || p.file;
    if (!p.files.length) warn('PW-002', who, 'files_modified is empty: file claims cannot be checked');
    if (!p.mustHaves) warn('PW-003', who, 'no must_haves: the verifier has nothing to check this plan against');
    if (p.tasks.length === 0) { if (p.hasStories) warn('PW-004', who, 'legacy story format: not linted at task level'); else err('PL-002', who, 'no <task> blocks and no story headings'); }
    const seen = new Set();
    for (const t of p.tasks) {
      const label = t.id || '(no id)';
      const miss = [];
      if (!t.id) miss.push('id'); if (!t.title) miss.push('title'); if (!t.files) miss.push('<files>'); if (!t.action) miss.push('<action>'); if (!t.automated) miss.push('<verify><automated>'); if (!t.done) miss.push('<done>');
      if (miss.length) err('PL-002', who, `task ${label} is missing ${miss.join(', ')}`);
      for (const [k, v] of Object.entries({ files: t.files, action: t.action, automated: t.automated, done: t.done })) if (v && PLACEHOLDER.test(v) && /^\{[^{}]*\}$/.test(v.trim())) err('PL-002', who, `task ${label} has an unfilled template placeholder in ${k}: ${v.trim().slice(0, 40)}`);
      if (t.id) {
        if (seen.has(t.id)) err('PL-002', who, `duplicate task id ${t.id}`); seen.add(t.id);
        if (p.id && !t.id.startsWith(`${p.id}.`) && t.id !== p.id) err('PL-002', who, `task id ${t.id} does not start with the plan id ${p.id}.`);
      }
    }
    for (const d of p.deps) if (!ids.has(d)) warn('PW-001', who, `depends_on ${d} names no plan in this phase (treated as external)`);
  }

  // Dependency graph: cycles, explicit waves, aggregator completeness, collisions.
  const nodes = plans.filter((p) => p.id).map((p) => ({ id: p.id, depends_on: p.deps }));
  let waves = null;
  try { waves = S.assignWaves(nodes).wave; } catch (e) { if (e instanceof S.SchedulerError) err('PL-003', null, e.message); else throw e; }
  if (waves) {
    for (const p of plans) {
      if (!p.id || p.wave == null || p.wave === '') continue;
      const w = Number(p.wave);
      if (!Number.isFinite(w)) continue;
      for (const d of p.deps) { const dp = plans.find((x) => x.id === d); if (dp && dp.wave != null && Number.isFinite(Number(dp.wave)) && w <= Number(dp.wave)) err('PL-004', p.id, `wave ${w} is not after dependency ${d} (wave ${dp.wave})`); }
    }
    const reach = (from) => { const seen = new Set(); const stack = [from]; while (stack.length) { const cur = stack.pop(); const pl = plans.find((x) => x.id === cur); for (const d of (pl ? pl.deps : [])) if (!seen.has(d)) { seen.add(d); stack.push(d); } } return seen; };
    const closure = new Map(plans.filter((p) => p.id).map((p) => [p.id, reach(p.id)]));
    for (const p of plans.filter((x) => x.aggregator && x.id)) {
      const missing = [...ids].filter((o) => o !== p.id && !closure.get(p.id).has(o));
      if (missing.length) err('PL-005', p.id, `aggregator plan does not (transitively) depend on: ${missing.join(', ')}`);
    }
    const real = plans.filter((p) => p.id);
    for (let i = 0; i < real.length; i++) for (let j = i + 1; j < real.length; j++) {
      const a = real[i]; const b = real[j];
      if (closure.get(a.id).has(b.id) || closure.get(b.id).has(a.id)) continue; // ordered: no collision
      const hit = a.files.flatMap((x) => b.files.filter((y) => S.claimsOverlap(x, y)).map((y) => (x === y ? x : `${x} ~ ${y}`)));
      if (hit.length) err('PL-006', `${a.id} / ${b.id}`, `both may run in parallel but claim ${hit.slice(0, 3).join(', ')}: add depends_on or split the files`);
    }
  }
  return { ok: errors.length === 0, errors, warnings, plans_checked: plans.length };
}

module.exports = { lintPhaseDir, parseTasks, readPlans, parseTasks, readPlans };
