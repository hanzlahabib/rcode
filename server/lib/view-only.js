/**
 * view_only gate (#967) — shared between dashboard.js (hides Run/Stop/Clean
 * affordances in the UI) and orchestrator.js (the actual server-side
 * enforcement on POST /api/run). Hiding the button alone is not a fix: any
 * automation that can drive the browser or read the orchestrator token can
 * still POST /api/run directly and spawn a --dangerously-skip-permissions
 * agent against the repo, so the refusal has to live on the server.
 *
 * P0-07: view-only is now the DEFAULT. Running agents from the dashboard is an
 * explicit opt-in: `dashboard.view_only: false` in .rcode/config.yaml, or
 * VIEW_ONLY=0/false in the environment. VIEW_ONLY=1/true still forces it on.
 */
'use strict';

const path = require('path');

/**
 * Re-read on every call (not cached) so toggling config.yaml takes effect
 * without restarting the dashboard/orchestrator processes. config.yaml is a
 * few hundred bytes, so the extra fs read per call is negligible.
 */
function isViewOnly(projectRoot) {
  const envFlag = String(process.env.VIEW_ONLY || '').toLowerCase();
  if (envFlag === '1' || envFlag === 'true') return true;
  if (envFlag === '0' || envFlag === 'false') return false; // explicit opt-in to run
  try {
    const cfg = require(path.join(__dirname, '..', '..', 'rcode', 'bin', 'lib', 'config.cjs'));
    const v = String(cfg.cmdGet(projectRoot, 'dashboard.view_only') ?? '').trim().toLowerCase();
    return v !== 'false'; // anything but an explicit `false` (unset, unreadable, typo) stays view-only
  } catch {
    return true; // fail closed
  }
}

module.exports = { isViewOnly };
