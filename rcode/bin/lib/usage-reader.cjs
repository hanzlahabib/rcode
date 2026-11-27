'use strict';
/**
 * usage-reader.cjs — real provider-reported token usage from a Claude Code
 * session transcript (JSONL), using ONLY an allowlist of numeric fields.
 * No message text is read into the result. Absent fields are null, never 0;
 * streamed assistant entries repeat the same message id, so usage is
 * de-duplicated by message id (last one wins). Stdlib only.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const FIELDS = ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'];
const MAX_BYTES = 64 * 1024 * 1024;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/** @returns {{messages:number, totals:Object<string,number|null>, models:string[], first_ts:string|null, last_ts:string|null, skipped_lines:number}} */
function summarizeTranscriptText(text) {
  const byId = new Map();
  const models = new Set();
  let skipped = 0; let first = null; let last = null; let anon = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { skipped++; continue; }
    const m = e && e.message;
    if (!m || m.role !== 'assistant' || !m.usage || typeof m.usage !== 'object') continue;
    const id = typeof m.id === 'string' ? m.id : `anon-${anon++}`;
    const u = {};
    for (const f of FIELDS) u[f] = num(m.usage[f]);
    byId.set(id, u);
    if (typeof m.model === 'string') models.add(m.model);
    if (typeof e.timestamp === 'string') { first = first || e.timestamp; last = e.timestamp; }
  }
  const totals = Object.fromEntries(FIELDS.map((f) => [f, null]));
  for (const u of byId.values()) for (const f of FIELDS) if (u[f] != null) totals[f] = (totals[f] || 0) + u[f];
  return { messages: byId.size, totals, models: [...models].sort(), first_ts: first, last_ts: last, skipped_lines: skipped };
}

/** Read a transcript only from under ~/.claude (host-provided path is not trusted blindly). */
function readTranscriptUsage(transcriptPath, { home = process.env.HOME || os.homedir() } = {}) {
  let real;
  try { real = fs.realpathSync(transcriptPath); } catch { return { ok: false, reason: 'transcript not found' }; }
  const allowed = fs.realpathSync(path.join(home, '.claude'));
  if (!real.startsWith(allowed + path.sep) || !real.endsWith('.jsonl')) return { ok: false, reason: 'transcript path is outside ~/.claude or not .jsonl' };
  const st = fs.statSync(real);
  if (st.size > MAX_BYTES) return { ok: false, reason: 'transcript too large to read' };
  return { ok: true, ...summarizeTranscriptText(fs.readFileSync(real, 'utf8')) };
}

module.exports = { summarizeTranscriptText, readTranscriptUsage, FIELDS };
