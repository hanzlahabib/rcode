'use strict';
/**
 * protected-paths.cjs — which paths an AGENT may not Write/Edit through the
 * host tool layer: evidence, ledger, approvals, gate pinning, .git, host
 * settings, env files (P2-02), plus Memory Bank files (P4-06 — must go through
 * `rcode-tools memory write|append` so secret-scan runs). Symlink-aware.
 * This module only DECIDES; pre-edit enforces. Same-user Bash can still write
 * outside the tool layer; this is a guard rail, not isolation.
 */
const fs = require('fs');
const path = require('path');

const PROTECTED = [
  /^\.rcode\/(?:evidence|runs|approvals)(?:\/|$)/,
  /^\.rcode\/gates\.approved$/,
  /^\.rcode\/state\.json\.lock$/,
  /^\.rcode\/consent-events\.jsonl$/,
  /^\.git(?:\/|$)/,
  /^\.claude\/settings(?:\.[\w-]+)?\.json$/,
  /(?:^|\/)\.env(?:\.[\w.-]+)?$/,
];

/** P4-06: Memory Bank writes must hit secret-scan via the memory CLI. */
const MEMORY_BANK = /^\.rcode\/memory(?:\/|$)/;

function realOrResolve(p) {
  // Resolve the deepest existing ancestor so a not-yet-created file under a symlinked dir is still caught.
  let cur = path.resolve(p); const tail = [];
  for (;;) {
    try { return path.join(fs.realpathSync(cur), ...tail.reverse()); } catch { const parent = path.dirname(cur); if (parent === cur) return path.resolve(p); tail.push(path.basename(cur)); cur = parent; }
  }
}

/** @returns {{protected:boolean, reason?:string, kind?:string}} */
function check(projectRoot, target) {
  const root = realOrResolve(projectRoot);
  const lexical = path.resolve(projectRoot, target);
  for (const abs of new Set([lexical, realOrResolve(lexical)])) {
    const rel = path.relative(abs.startsWith(root) ? root : path.resolve(projectRoot), abs).split(path.sep).join('/');
    if (rel.startsWith('..')) continue;
    if (MEMORY_BANK.test(rel)) {
      return {
        protected: true,
        kind: 'memory',
        reason: `${rel} is Memory Bank — use: node .rcode/bin/rcode-tools.cjs memory write|append --file <rel-under-memory> --text "..."|--stdin`,
      };
    }
    const hit = PROTECTED.find((re) => re.test(rel));
    if (hit) return { protected: true, kind: 'policy', reason: `${rel} is a protected path (evidence/ledger/approval/host-config)` };
  }
  return { protected: false };
}

module.exports = { check, PROTECTED, MEMORY_BANK };
