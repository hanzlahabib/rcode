/**
 * cli/lib/doctor-findings.cjs — ranked, evidence-backed findings for
 * `rcode doctor --tokens` (additive to doctor-tokens.cjs, which measures the
 * fixed listing). Strictly read-only: no LLM, no network, no writes, no
 * secret values (MCP server NAMES only). Anything not observable is reported
 * under `unknown`, never as zero. Static byte/char figures are estimates, not
 * provider token counts.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { homedir } = require('./homedir.cjs');

const SCHEMA_VERSION = 1;
const SEVERITY_RANK = { high: 0, medium: 1, low: 2, info: 3 };
const STATE_BRIEF_THRESHOLD_BYTES = 40 * 1024;
const MCP_SERVER_ADVISORY = 8;
const EXPECTED_SAFETY_HOOKS = ['bash-guard', 'pre-edit'];

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const sha = (file) => { try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); } catch { return null; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };

function hookSubcommands(settings) {
  const found = new Set();
  const walk = (v) => {
    if (typeof v === 'string') { for (const m of v.matchAll(/rcode-hooks(?:\.cjs)?["']?\s+([a-z-]+)/g)) found.add(m[1]); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(settings && settings.hooks);
  return found;
}

function finding(f) {
  return { tokens_est: null, evidence: [], confidence: 'medium', requires_confirmation: false, ...f };
}

/**
 * @param {string} cwd
 * @param {object} measured result of measureTokens(cwd)
 * @param {{packageRoot?: string}} [opts]
 */
function analyze(cwd, measured, { packageRoot } = {}) {
  const home = homedir();
  const findings = [];
  const unknown = [];
  const excluded = [];

  // Scope de-duplication: a project whose .claude resolves to the global one is one scope, not two.
  const gClaude = real(path.join(home, '.claude'));
  const pClaude = real(path.join(cwd, '.claude'));
  const sameScope = gClaude && pClaude && gClaude === pClaude;
  if (sameScope) excluded.push('project scope: its .claude resolves to the global .claude (counted once)');

  // Duplicate LOADED definitions across active scopes (disk mirrors alone are not flagged).
  if (!sameScope && gClaude && pClaude) {
    const names = (c) => { try { return fs.readdirSync(path.join(c, 'skills')).filter((n) => n.startsWith('rcode-')); } catch { return []; } };
    const g = new Set(names(gClaude));
    const dup = names(pClaude).filter((n) => g.has(n));
    if (dup.length) {
      findings.push(finding({
        id: 'duplicate-loaded-skills', severity: 'medium',
        title: `${dup.length} rcode skills are installed in BOTH the global and the project scope`,
        evidence: dup.slice(0, 5).map((n) => `.claude/skills/${n}`),
        remedy: 'Keep one scope (project-local first). Remove the other with the installer, after a diff/backup.',
        confidence: 'high', requires_confirmation: true,
      }));
    }
  }

  // Profile / listing size.
  const g = (measured.scopes || []).find((s) => s.scope === 'global');
  if (g && g.installed && g.profile !== 'minimal' && g.profile !== 'lean' && g.overGate) {
    findings.push(finding({
      id: 'full-profile-over-gate', severity: 'medium',
      title: `Global listing is ${g.total} tok (estimated, chars/4) vs the ${measured.gate} tok minimal-profile gate`,
      evidence: [`profile: ${g.profile ?? 'unknown'}`, `skills ${g.skills.tokens}, commands ${g.commands.tokens}, agents ${g.agents.tokens} tok`],
      tokens_est: g.total - measured.gate,
      remedy: 'Install the minimal profile for everyday work (previews removals, backs up first). This does not change what a full project run loads.',
      confidence: 'low', requires_confirmation: true,
    }));
  }

  // Safety hook registration.
  const registered = new Set();
  const hookFiles = [path.join(home, '.claude', 'settings.json'), path.join(cwd, '.claude', 'settings.json'), path.join(cwd, '.claude', 'settings.local.json')];
  for (const f of hookFiles) for (const s of hookSubcommands(readJson(f))) registered.add(s);
  const installed = (measured.scopes || []).some((s) => s.installed);
  if (installed) {
    const missing = EXPECTED_SAFETY_HOOKS.filter((h) => !registered.has(h));
    if (missing.length) {
      findings.push(finding({
        id: 'safety-hooks-not-registered', severity: 'high',
        title: `Safety hook(s) not registered: ${missing.join(', ')}`,
        evidence: [`registered rcode hooks: ${[...registered].sort().join(', ') || 'none'}`, 'checked: global, project and local .claude/settings*.json'],
        remedy: 'Enable the opt-in hooks (rcode enable-hooks). Until then the guard rules are prose only and cannot block anything.',
        confidence: 'high', requires_confirmation: true,
      }));
    }
  }

  // MCP: names and counts only, never values (config can hold secrets).
  const mcpNames = new Set();
  const cj = readJson(path.join(home, '.claude.json'));
  if (cj && cj.mcpServers) Object.keys(cj.mcpServers).forEach((n) => mcpNames.add(n));
  const pj = readJson(path.join(cwd, '.mcp.json'));
  if (pj && pj.mcpServers) Object.keys(pj.mcpServers).forEach((n) => mcpNames.add(n));
  if (mcpNames.size > MCP_SERVER_ADVISORY) {
    findings.push(finding({
      id: 'many-mcp-servers', severity: 'low',
      title: `${mcpNames.size} MCP servers are configured; each adds tool schemas to every session that loads it`,
      evidence: [`names: ${[...mcpNames].sort().slice(0, 12).join(', ')}${mcpNames.size > 12 ? ', ...' : ''}`],
      remedy: 'Enable servers per project (project-level disabledMcpServers) instead of removing them globally. Schema size per server is not observable from config, so no saving is claimed.',
      confidence: 'low', requires_confirmation: true,
    }));
  } else if (!cj) unknown.push('mcp: ~/.claude.json not readable; server count unknown');

  // state.json size.
  const stateFile = path.join(cwd, '.rcode', 'state.json');
  try {
    const bytes = fs.statSync(stateFile).size;
    if (bytes > STATE_BRIEF_THRESHOLD_BYTES) {
      findings.push(finding({
        id: 'large-state-json', severity: 'medium',
        title: `state.json is ${bytes} bytes; reading it raw into context is expensive`,
        evidence: [path.relative(cwd, stateFile)], tokens_est: Math.ceil(bytes / 4),
        remedy: 'Use `rcode-tools state brief` (a bounded projection) instead of cat-ing state.json.',
        confidence: 'high',
      }));
    }
  } catch { /* no state.json */ }

  // Installed-vs-package drift (content hash of rcode-* agent files).
  if (packageRoot) {
    let drifted = 0; let compared = 0;
    for (const claude of [gClaude, pClaude].filter(Boolean)) {
      const dir = path.join(claude, 'agents');
      let files = [];
      try { files = fs.readdirSync(dir).filter((n) => n.startsWith('rcode-') && n.endsWith('.md')); } catch { /* none */ }
      for (const n of files) {
        const src = sha(path.join(packageRoot, 'rcode', 'agents', n));
        if (!src) continue;
        compared++;
        if (src !== sha(path.join(dir, n))) drifted++;
      }
      if (sameScope) break;
    }
    if (drifted > 0) {
      findings.push(finding({
        id: 'installed-agents-drift', severity: 'low',
        title: `${drifted} of ${compared} installed rcode agents differ from this package version`,
        evidence: ['compared sha256 of installed .claude/agents/rcode-*.md with the package copy'],
        remedy: 'Re-run the installer (it backs up modified files first) or review the local edits.',
        confidence: 'high', requires_confirmation: true,
      }));
    }
  }

  // Usage telemetry availability: absent data is unknown, not zero.
  let usageLines = null;
  try { usageLines = fs.readFileSync(path.join(cwd, '.rcode', 'telemetry', 'cost.jsonl'), 'utf8').split('\n').filter(Boolean).length; } catch { /* absent */ }
  if (usageLines == null) unknown.push('provider_token_usage: no .rcode/telemetry/cost.jsonl; measured usage is unknown (static estimates only)');
  else if (usageLines === 0) unknown.push('provider_token_usage: .rcode/telemetry/cost.jsonl is empty');

  // Memory injected at session start (bounded by its own cap).
  try {
    const ms = require(path.join(packageRoot || path.join(__dirname, '..', '..'), 'rcode', 'bin', 'lib', 'memory-select.cjs'));
    const ctx = ms.formatMemoryContext(ms.selectMemoryChunks(cwd));
    if (ctx) {
      const capped = ms.capMemoryContext(ctx).length;
      findings.push(finding({
        id: 'memory-injection-size', severity: 'info',
        title: `Session-start memory injection is ~${Math.ceil(capped / 4)} tok (estimated), capped at ${ms.SESSION_START_MEMORY_MAX_CHARS} chars`,
        evidence: ['.rcode/memory'], tokens_est: Math.ceil(capped / 4), confidence: 'high',
        remedy: 'No action needed unless this is large relative to the task; the cap is enforced.',
      }));
    }
  } catch { unknown.push('memory: injection size could not be computed'); }

  unknown.push('hidden harness/system prompts and MCP tool schemas are not observable and are excluded from every figure');
  findings.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || (b.tokens_est || 0) - (a.tokens_est || 0));
  return { schema_version: SCHEMA_VERSION, findings, unknown, excluded };
}

module.exports = { analyze, SCHEMA_VERSION };
