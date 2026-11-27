/**
 * permission-mode.js — P0-07: how the dashboard launches Claude Code.
 *
 * Orchestrated sessions run in a detached PTY with no human at the keyboard. They used to be launched
 * with a hard-coded --dangerously-skip-permissions: any local command, no gate. The mode is now
 * configurable and defaults to `acceptEdits` (file edits allowed; everything else is still gated).
 * `bypassPermissions` (the old behaviour) is possible only by explicit opt-in, and an unknown or
 * misspelled value falls back to the SAFE default, never to the dangerous one.
 *
 * Config: `dashboard.permission_mode` in .rcode/config.yaml, or ORCH_PERMISSION_MODE in the environment.
 */
'use strict';

const path = require('path');

const PERMISSION_MODES = new Set(['acceptEdits', 'plan', 'default', 'bypassPermissions']);
const DEFAULT_MODE = 'acceptEdits';

function permissionMode(projectRoot, env = process.env) {
  let mode = String(env.ORCH_PERMISSION_MODE || '').trim();
  if (!mode && projectRoot) {
    try {
      const cfg = require(path.join(__dirname, '..', '..', 'rcode', 'bin', 'lib', 'config.cjs'));
      mode = String(cfg.cmdGet(projectRoot, 'dashboard.permission_mode') || '').trim();
    } catch { mode = ''; }
  }
  return PERMISSION_MODES.has(mode) ? mode : DEFAULT_MODE;
}

/** argv for `claude` (prompt first, as the interactive entry expects). */
function claudeArgs(projectRoot, model, prompt, env = process.env) {
  const base = [prompt, '--permission-mode', permissionMode(projectRoot, env)];
  return model ? [...base, '--model', model] : base;
}

module.exports = { permissionMode, claudeArgs, PERMISSION_MODES, DEFAULT_MODE };
