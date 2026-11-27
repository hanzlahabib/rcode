'use strict';
/**
 * protected-paths.cjs — P2-02 (policy only): which paths an AGENT may not
 * write: evidence, ledger, approvals, gate pinning, .git, host settings, env
 * files. Symlink-aware: a link that points into a protected path is protected.
 * This module only DECIDES; it is deliberately not registered as a blocking
 * Edit/Write hook (that is the first blocking edit policy and needs the
 * owner's approval). Same-user processes can still write these files outside
 * the host's tool layer; this is a guard rail, not isolation.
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

function realOrResolve(p) {
  // Resolve the deepest existing ancestor so a not-yet-created file under a symlinked dir is still caught.
  let cur = path.resolve(p); const tail = [];
  for (;;) {
    try { return path.join(fs.realpathSync(cur), ...tail.reverse()); } catch { const parent = path.dirname(cur); if (parent === cur) return path.resolve(p); tail.push(path.basename(cur)); cur = parent; }
  }
}

/** @returns {{protected:boolean, reason?:string}} */
function check(projectRoot, target) {
  const root = realOrResolve(projectRoot);
  const lexical = path.resolve(projectRoot, target);
  for (const abs of new Set([lexical, realOrResolve(lexical)])) {
    const rel = path.relative(abs.startsWith(root) ? root : path.resolve(projectRoot), abs).split(path.sep).join('/');
    if (rel.startsWith('..')) continue;
    const hit = PROTECTED.find((re) => re.test(rel));
    if (hit) return { protected: true, reason: `${rel} is a protected path (evidence/ledger/approval/host-config)` };
  }
  return { protected: false };
}

module.exports = { check, PROTECTED };
