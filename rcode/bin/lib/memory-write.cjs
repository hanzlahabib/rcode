'use strict';
/**
 * memory-write.cjs — P4-06: single write path for Memory Bank files.
 *
 * Agents and workflows must persist memory through this module (or the
 * `rcode-tools memory write|append` CLI) so every byte hits secret-scan
 * before it lands on disk. Direct Write/Edit of `.rcode/memory/**` bypasses
 * redaction — that is the failure mode this closes for memory-update and
 * memory-distill.
 *
 * Stdlib only. Mirrors to `.rcode/bin/lib/` for dogfood.
 */

const fs = require('fs');
const path = require('path');
const { redactSecrets } = require('./secret-scan.cjs');

/**
 * Resolve a memory-relative path under RCODE_DIR/memory. Rejects escapes.
 * @param {string} rcodeDir
 * @param {string} relPath e.g. "project/decisions.md" or "distillates/project.distillate.md"
 */
function resolveMemoryPath(rcodeDir, relPath) {
  if (!relPath || typeof relPath !== 'string') {
    throw new Error('memory write requires a relative path under .rcode/memory/');
  }
  // Reject absolutes before stripping — otherwise "/tmp/x" becomes "tmp/x" under memory.
  if (path.isAbsolute(relPath) || /^[A-Za-z]:[\\/]/.test(relPath)) {
    throw new Error(`refusing unsafe memory path: ${relPath}`);
  }
  const cleaned = relPath.replace(/^[/\\]+/, '').replace(/\\/g, '/');
  if (!cleaned || cleaned.includes('..')) {
    throw new Error(`refusing unsafe memory path: ${relPath}`);
  }
  const memoryRoot = path.resolve(rcodeDir, 'memory');
  const abs = path.resolve(memoryRoot, cleaned);
  if (abs !== memoryRoot && !abs.startsWith(memoryRoot + path.sep)) {
    throw new Error(`refusing path outside memory root: ${relPath}`);
  }
  return { abs, rel: cleaned, memoryRoot };
}

/**
 * Write (overwrite) a memory file after secret redaction.
 * @returns {{ok:true, path:string, redacted:number, bytes:number}}
 */
function writeMemoryFile(rcodeDir, relPath, text) {
  const { abs, rel } = resolveMemoryPath(rcodeDir, relPath);
  const scanned = redactSecrets(String(text));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, scanned.text, 'utf8');
  return {
    ok: true,
    path: path.join('memory', rel).replace(/\\/g, '/'),
    redacted: scanned.redactions,
    bytes: Buffer.byteLength(scanned.text, 'utf8'),
  };
}

/**
 * Append text to a memory file after secret redaction.
 * Creates the file (and parents) if missing.
 * @returns {{ok:true, path:string, redacted:number, bytes:number}}
 */
function appendMemoryFile(rcodeDir, relPath, text) {
  const { abs, rel } = resolveMemoryPath(rcodeDir, relPath);
  const scanned = redactSecrets(String(text));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.appendFileSync(abs, scanned.text, 'utf8');
  return {
    ok: true,
    path: path.join('memory', rel).replace(/\\/g, '/'),
    redacted: scanned.redactions,
    bytes: Buffer.byteLength(scanned.text, 'utf8'),
  };
}

/**
 * Redact free-form text that will be persisted elsewhere (e.g. state.decisions).
 * Does not touch the filesystem.
 * @returns {{text:string, redacted:number}}
 */
function redactForPersist(text) {
  const scanned = redactSecrets(String(text));
  return { text: scanned.text, redacted: scanned.redactions };
}

/**
 * CLI: memory write|append --file <rel> --text "..." | --stdin
 */
function dispatch(args, { RCODE_DIR }) {
  const sub = args[0];
  if (sub !== 'write' && sub !== 'append') {
    throw new Error('memory subcommand: write | append  (also: memory-digest via top-level)');
  }
  const flag = (name) => {
    const i = args.indexOf(`--${name}`);
    return i !== -1 ? args[i + 1] : undefined;
  };
  const file = flag('file');
  if (!file) throw new Error(`memory ${sub} requires --file <path-under-memory>`);

  let text = flag('text');
  if (args.includes('--stdin')) {
    text = fs.readFileSync(0, 'utf8');
  }
  if (text == null || text === '') {
    throw new Error(`memory ${sub} requires --text "..." or --stdin`);
  }

  return sub === 'write'
    ? writeMemoryFile(RCODE_DIR, file, text)
    : appendMemoryFile(RCODE_DIR, file, text);
}

module.exports = {
  resolveMemoryPath,
  writeMemoryFile,
  appendMemoryFile,
  redactForPersist,
  dispatch,
};
