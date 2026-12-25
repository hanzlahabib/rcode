'use strict';
/**
 * FIXLIST #19 — detect Python 3.10+ for workflow/skill guidance.
 * Prefer `python3`, fall back to `python`. Warn (never fail) if missing or old.
 * Stdlib only — safe to unit-test without picocolors / full doctor graph.
 */
const { spawnSync } = require('child_process');

function probePython310() {
  for (const bin of ['python3', 'python']) {
    const r = spawnSync(bin, ['-c', 'import sys; print("%d.%d" % sys.version_info[:2])'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    if (r.status !== 0 || !r.stdout) continue;
    const ver = String(r.stdout).trim();
    const [maj, min] = ver.split('.').map((n) => parseInt(n, 10));
    if (!(maj >= 3) || (maj === 3 && min < 10)) {
      return {
        label: 'Python ≥ 3.10',
        status: 'warn',
        message: `${bin} ${ver} — workflows that call python3 / rcode_init.py need 3.10+`,
      };
    }
    return { label: 'Python ≥ 3.10', status: 'ok', message: `${bin} ${ver}` };
  }
  return {
    label: 'Python ≥ 3.10',
    status: 'warn',
    message: 'python3 not found — install 3.10+ for init scripts and python3 one-liners in workflows',
  };
}

module.exports = { probePython310 };
