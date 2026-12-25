/**
 * cli/lib/install-hooks.cjs — install-time preference resolution (commit
 * planning, guardrail hooks) and idempotent marked-block writers for
 * .gitignore, IDE rule files (CLAUDE.md/AGENTS.md/.mdc), and the git
 * pre-commit hook.
 *
 * Split out of cli/install.js (#1066 Phase 1) — mechanical move, no
 * behavior change.
 */

const fs = require('fs');
const path = require('path');
const clack = require('@clack/prompts');
const { writeFileAtomic } = require('./fsutil.cjs');
const { PACKAGE_ROOT } = require('./install-shared.cjs');

/**
 * Resolve commit-planning preference — CLI flag wins, then interactive
 * prompt (when TTY + not --yes), else default to true (commit planning
 * artifacts so they version with the code). #189.
 */
async function resolveCommitPlanning(opts) {
  if (opts.commitPlanning !== null) return opts.commitPlanning;
  if (opts.global) return false; // global install: no planning artifacts
  if (opts.noPrompt) return true; // non-interactive project install: commit planning by default (#936)

  // Issue #685: on re-install, read the existing .rcode/config.yaml and use
  // its commit_planning value as the default. Otherwise the new prompt
  // answer overwrites .gitignore but NOT config.yaml, leaving two sources of
  // truth that silently diverge. Users on re-install almost always want to
  // KEEP their existing setting unless they explicitly pass --commit-planning.
  let existingValue = null;
  try {
    const cfgPath = path.join(opts.target, '.rcode', 'config.yaml');
    if (fs.existsSync(cfgPath)) {
      const cfg = fs.readFileSync(cfgPath, 'utf8');
      const m = cfg.match(/^commit_planning:\s*(true|false)\s*$/m);
      if (m) existingValue = m[1] === 'true';
    }
  } catch { /* fall through to prompt */ }

  if (opts.yes || !process.stdin.isTTY) {
    return existingValue !== null ? existingValue : true; // honor existing on re-install
  }

  const initialValue = existingValue === false ? 'gitignore' : 'commit';
  const choice = await clack.select({
    message: existingValue !== null
      ? '📋 .planning/ tracking — current setting preserved unless you change it.'
      : '📋 .planning/ holds PRDs, roadmaps, sprints, SUMMARY files. How should they be tracked?',
    initialValue,
    options: [
      { value: 'commit',    label: 'Commit',    hint: 'collaborators see the same plans (recommended)' },
      { value: 'gitignore', label: 'Gitignore', hint: 'planning stays local (good for sensitive PRDs)' },
    ],
  });

  if (clack.isCancel(choice)) {
    clack.cancel('Install cancelled.');
    process.exit(0);
  }

  return choice === 'commit';
}

/**
 * Resolve whether to merge rcode's guardrail hooks (pre-edit, bash-guard,
 * prompt-router, etc.) into .claude/settings.json at install time. Default
 * is ON — flag wins, else interactive confirm (Y default) on TTY installs,
 * else default-on for --yes/--no-prompt/non-TTY runs so hooks work out of
 * the box without requiring a separate /rcode-enable-hooks step.
 */
async function resolveEnableHooks(opts) {
  if (opts.enableHooks !== null) return opts.enableHooks;
  if (opts.global) return false; // global install has no project-local .claude/settings.json target
  if (!opts.ides.includes('claude')) return false; // hooks are Claude Code specific
  if (opts.noPrompt || opts.yes || !process.stdin.isTTY) return true;

  const enable = await clack.confirm({
    message: '🛡️  Enable rcode guardrail hooks in .claude/settings.json? (pre-edit checks, bash-guard, prompt-router, etc.)',
    initialValue: true,
  });

  if (clack.isCancel(enable)) {
    clack.cancel('Install cancelled.');
    process.exit(0);
  }

  return enable;
}

/**
 * Merge rcode's opt-in guardrail hooks (rcode/templates/settings-hooks.json)
 * into .claude/settings.json. Idempotent — skips matcher+command pairs that
 * already exist. Mirrors the /rcode-enable-hooks workflow so a fresh install
 * doesn't require running that command separately.
 *
 * Returns: { action: 'merged' | 'skipped-flag' | 'skipped-template-missing' | 'skipped-error' }
 */
function ensureRcodeSettingsHooks(target, options = {}) {
  if (options.enableHooks !== true) return { action: 'skipped-flag' };

  const templatePath = path.join(PACKAGE_ROOT, 'rcode', 'templates', 'settings-hooks.json');
  if (!fs.existsSync(templatePath)) return { action: 'skipped-template-missing' };

  let template;
  try {
    template = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
  } catch {
    return { action: 'skipped-error' };
  }

  const settingsDir = path.join(target, '.claude');
  const settingsPath = path.join(settingsDir, 'settings.json');

  let settings = {};
  if (fs.existsSync(settingsPath)) {
    try {
      settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch {
      return { action: 'skipped-error' };
    }
  }

  settings.hooks = settings.hooks || {};

  // An rcode-owned hook entry is any command that runs rcode-hooks.cjs. Match on
  // the subcommand it dispatches (pre-edit, stop, bash-guard, …) so a superseded
  // form of the SAME hook is replaced rather than accumulated beside the new one.
  // Two command shapes exist in the wild and both must resolve to the same
  // subcommand, or a superseded entry is never recognised as superseded:
  //   pre-v4.12.1:  node .rcode/bin/rcode-hooks.cjs stop
  //   current:      sh -c 'H=".rcode/bin/rcode-hooks.cjs"; … exec node "$H" stop || exit 0'
  // In the current form the path and the subcommand are far apart, so a pattern
  // anchored on the filename finds nothing.
  const VALID_SUBS = new Set([
    'pre-edit', 'pre-workflow', 'post-commit', 'bash-guard', 'pre-compact',
    'stop-verify', 'cost-track', 'stop', 'compact-nudge', 'pre-tool-use',
    'prompt-router', 'session-start', 'drift', 'task-gate', 'read-guard',
  ]);
  const rcodeHookSub = (cmd) => {
    if (typeof cmd !== 'string' || !cmd.includes('rcode-hooks.cjs')) return null;
    const direct = cmd.match(/rcode-hooks\.cjs["']?\s+([a-z-]+)/);
    if (direct && VALID_SUBS.has(direct[1])) return direct[1];
    const viaVar = cmd.match(/\$H["']?\s+([a-z-]+)/);
    if (viaVar && VALID_SUBS.has(viaVar[1])) return viaVar[1];
    return null;
  };

  let replaced = 0;
  for (const [hookType, matchers] of Object.entries(template.hooks || {})) {
    settings.hooks[hookType] = settings.hooks[hookType] || [];
    for (const incoming of matchers) {
      let existingMatcher = settings.hooks[hookType].find((m) => m.matcher === incoming.matcher);
      if (!existingMatcher) {
        existingMatcher = { matcher: incoming.matcher, hooks: [] };
        settings.hooks[hookType].push(existingMatcher);
      }
      for (const hook of incoming.hooks) {
        const sub = rcodeHookSub(hook.command);

        // Drop any rcode-owned entry for the same subcommand whose command text
        // differs from what we are installing. Purely additive merging is how a
        // project ends up running BOTH the pre-v4.12.1 bare
        // `node .rcode/bin/rcode-hooks.cjs stop` and its worktree-safe
        // replacement — the old one then throws MODULE_NOT_FOUND on every event
        // inside a worktree, forever, and no amount of reinstalling removes it.
        // Only rcode's own entries are touched; a user's or another tool's hooks
        // never match rcodeHookSub().
        if (sub) {
          // Sweep EVERY matcher block for this hook type, not just the one we
          // matched. A stale entry commonly sits under a different matcher than
          // the template now uses, and a per-block filter walks straight past it
          // — which is how the superseded command survived a reinstall.
          for (const block of settings.hooks[hookType]) {
            if (!Array.isArray(block.hooks)) continue;
            const before = block.hooks.length;
            block.hooks = block.hooks.filter((h) =>
              !(rcodeHookSub(h.command) === sub && h.command !== hook.command));
            replaced += before - block.hooks.length;
          }
        }

        const dup = existingMatcher.hooks.some((h) => h.command === hook.command && h.type === hook.type);
        if (!dup) existingMatcher.hooks.push(hook);
      }
    }
  }

  try {
    fs.mkdirSync(settingsDir, { recursive: true });
    writeFileAtomic(settingsPath, JSON.stringify(settings, null, 2) + '\n');
    return { action: 'merged', replaced };
  } catch {
    return { action: 'skipped-error' };
  }
}

/**
 * Ensure the target project's .gitignore has the rcode-managed block.
 *
 * Idempotent via a sentinel comment line. On first install, appends a block
 * that separates:
 *   - installed methodology files (ignored; re-install to refresh)
 *   - user's project config, state, and planning artifacts (committable)
 *
 * If the user already has a block (marker present) we leave their customizations
 * alone. This function is best-effort — never throws. A missing .gitignore
 * is created. A read/write error is logged and install continues.
 *
 * Returns: { action: 'created' | 'appended' | 'already-present' | 'skipped-error' }
 */
function ensureRcodeGitignore(target, options = {}) {
  const commitPlanning = options.commitPlanning !== false; // default true
  const BEGIN = '# ===== rcode-managed gitignore block (npx @hanzlaa/rcode install) =====';
  const END   = '# ===== end rcode-managed gitignore block =====';

  const lines = [
    '',
    BEGIN,
    '# Added automatically on first rcode install. Idempotent — safe to re-run.',
    '# Edit `commit_planning` in .rcode/config.yaml to flip planning-artifact tracking.',
    '',
    '# Installed methodology files (regenerate with: npx @hanzlaa/rcode install)',
    '.claude/',
    '.rcode/bin/',
    '.rcode/data/',
    '.rcode/workflows/',
    '.rcode/references/',
    '.rcode/commands/',
    '.rcode/skills/',
    '',
    '# Pulled rcode brain content (refresh with: rcode brain pull)',
    '.rcode/brain/rcode-github/',
    '.rcode/brain/rcode-docs/',
    '.rcode/brain/best-practices/',
    '',
    '# Personal customization layer — team overrides (.rcode/custom/<name>.md)',
    '# ARE committed; the .user.md layer is per-developer and is not.',
    '.rcode/custom/*.user.md',
    '',
    '# Runtime noise',
    'node_modules/',
    '.rcode/state.json.lock',
    '.rcode/HANDOFF.json',
    '.rcode/backups/',
    '.rcode/HANDOFF.precompact.json',
    '.planning/debug/',
    '.planning/_backup/',
  ];

  if (!commitPlanning) {
    lines.push(
      '',
      '# Planning artifacts — kept local (commit_planning: false)',
      '.planning/'
    );
  }

  lines.push(
    '',
    '# What you DO commit:',
    '#   .rcode/config.yaml        - project mode/language/profile/commit_planning',
    '#   .rcode/state.json         - decisions, roadmap pointer, blockers',
    '#   .rcode/brain/sources.yaml - brain source manifest',
    commitPlanning
      ? '#   .planning/                - PRD, roadmap, sprints, SUMMARY.md files'
      : '#   (planning artifacts are NOT committed — see commit_planning in config)',
    END,
    ''
  );
  const BLOCK = lines.join('\n');

  const gitignorePath = path.join(target, '.gitignore');
  try {
    if (!fs.existsSync(gitignorePath)) {
      writeFileAtomic(gitignorePath, BLOCK);
      return { action: 'created' };
    }
    const existing = fs.readFileSync(gitignorePath, 'utf8');
    // Replace existing rcode block using indexOf (regex escaping on the
    // sentinel is fiddly — indexOf is deterministic and easier to audit).
    function spliceBlock(text, newBlock) {
      const start = text.indexOf(BEGIN);
      if (start < 0) return null;
      const endIdx = text.indexOf(END, start);
      // If BEGIN exists but END is missing (manual edit removed it), strip
      // everything from BEGIN to EOF and rewrite — avoids duplicate blocks.
      if (endIdx < 0) {
        let sliceStart = start;
        if (sliceStart > 0 && text[sliceStart - 1] === '\n') sliceStart -= 1;
        return text.slice(0, sliceStart) + newBlock;
      }
      let sliceStart = start;
      if (sliceStart > 0 && text[sliceStart - 1] === '\n') sliceStart -= 1;
      let sliceEnd = endIdx + END.length;
      if (text[sliceEnd] === '\n') sliceEnd += 1;
      return text.slice(0, sliceStart) + newBlock + text.slice(sliceEnd);
    }
    if (existing.includes(BEGIN)) {
      const rewritten = spliceBlock(existing, BLOCK);
      if (rewritten !== null && rewritten !== existing) {
        writeFileAtomic(gitignorePath, rewritten);
        return { action: 'updated' };
      }
      return { action: 'already-present' };
    }
    writeFileAtomic(gitignorePath, existing + BLOCK);
    return { action: 'appended' };
  } catch (err) {
    return { action: 'skipped-error', error: err.message };
  }
}

/**
 * Splice a BEGIN/END-delimited block into a text file, creating the file if
 * missing, replacing the block in place if a prior version exists, or
 * appending if the file exists without the block yet. Shared by any
 * "own one marked section of a user-owned file" writer (gitignore, rule
 * files, etc.) so the splice logic (and its edge cases — missing END,
 * trailing newlines) lives in one place.
 *
 * Returns: { action: 'created' | 'appended' | 'updated' | 'already-present' | 'skipped-error', error? }
 */
function spliceMarkedBlockIntoFile(filePath, begin, end, block) {
  try {
    if (!fs.existsSync(filePath)) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileAtomic(filePath, block);
      return { action: 'created' };
    }
    const existing = fs.readFileSync(filePath, 'utf8');

    function splice(text, newBlock) {
      const start = text.indexOf(begin);
      if (start < 0) return null;
      const endIdx = text.indexOf(end, start);
      if (endIdx < 0) {
        let sliceStart = start;
        if (sliceStart > 0 && text[sliceStart - 1] === '\n') sliceStart -= 1;
        return text.slice(0, sliceStart) + newBlock;
      }
      let sliceStart = start;
      if (sliceStart > 0 && text[sliceStart - 1] === '\n') sliceStart -= 1;
      let sliceEnd = endIdx + end.length;
      if (text[sliceEnd] === '\n') sliceEnd += 1;
      return text.slice(0, sliceStart) + newBlock + text.slice(sliceEnd);
    }

    if (existing.includes(begin)) {
      const rewritten = splice(existing, block);
      if (rewritten !== null && rewritten !== existing) {
        writeFileAtomic(filePath, rewritten);
        return { action: 'updated' };
      }
      return { action: 'already-present' };
    }
    const sep = existing.endsWith('\n') ? '\n' : '\n\n';
    writeFileAtomic(filePath, existing + sep + block);
    return { action: 'appended' };
  } catch (err) {
    return { action: 'skipped-error', error: err.message };
  }
}

/**
 * Ensure every installed IDE's rule file carries a short, rcode-owned block
 * naming the rcode core loop and `/rcode-do` as the fallback router. This is
 * NOT a full CLAUDE.md/AGENTS.md rewrite — it only owns its own marked section (or, for cursor/windsurf, a dedicated rcode-* rule file) so
 * a project's existing rule content is never touched or reordered.
 *
 * - claude / vscode → root CLAUDE.md (splice, file created if missing)
 * - codex           → root AGENTS.md (splice, file created if missing)
 * - cursor          → .cursor/rules/rcode-prefer-do.mdc (dedicated, always rewritten)
 * - windsurf        → .windsurf/rules/rcode-prefer-do.mdc (dedicated, always rewritten)
 * - gemini / antigravity / grok → skipped (no single canonical project rule file yet)
 *
 * Returns: { [ide]: { action, error? } } per IDE actually written.
 */
function ensureRcodePreferredCommandRule(target, ides) {
  const results = {};
  const idSet = new Set(ides || []);

  // Kept to ~60 words: this block is in context on every turn. It names the
  // core loop and makes /rcode-do the fallback, not the gate — routing every
  // task through the picker costs a workflow load plus a question per task.
  const md = (heading) => [
    `## ${heading}`,
    '',
    'This project uses rcode (`.rcode/`, `.planning/`). Core loop: /rcode-plan -> /rcode-execute ->',
    '/rcode-verify-phase -> /rcode-ship. /rcode-status shows state, /rcode-next advances,',
    '/rcode-quick does a small task end-to-end, /rcode-help lists the rest. Use the command that',
    'matches the task directly; use /rcode-do only if unsure which command fits. Trivial',
    'single-file edits need none of this.',
  ].join('\n');

  if (idSet.has('claude') || idSet.has('vscode')) {
    const BEGIN = '<!-- ===== rcode-managed rule block (npx @hanzlaa/rcode install) ===== -->';
    const END = '<!-- ===== end rcode-managed rule block ===== -->';
    const block = `${BEGIN}\n\n${md('rcode')}\n\n${END}\n`;
    results.claude = spliceMarkedBlockIntoFile(path.join(target, 'CLAUDE.md'), BEGIN, END, block);
  }

  if (idSet.has('codex')) {
    const BEGIN = '<!-- ===== rcode-managed rule block (npx @hanzlaa/rcode install) ===== -->';
    const END = '<!-- ===== end rcode-managed rule block ===== -->';
    const block = `${BEGIN}\n\n${md('rcode')}\n\n${END}\n`;
    results.codex = spliceMarkedBlockIntoFile(path.join(target, 'AGENTS.md'), BEGIN, END, block);
  }

  if (idSet.has('cursor')) {
    const content = [
      '---',
      'description: rcode core loop and when to use /rcode-do',
      'alwaysApply: true',
      '---',
      '',
      md('rcode'),
      '',
    ].join('\n');
    try {
      const p = path.join(target, '.cursor', 'rules', 'rcode-prefer-do.mdc');
      fs.mkdirSync(path.dirname(p), { recursive: true });
      writeFileAtomic(p, content);
      results.cursor = { action: 'written' };
    } catch (err) {
      results.cursor = { action: 'skipped-error', error: err.message };
    }
  }

  if (idSet.has('windsurf')) {
    const content = [
      '---',
      'description: rcode core loop and when to use /rcode-do',
      'trigger: always_on',
      '---',
      '',
      md('rcode'),
      '',
    ].join('\n');
    try {
      const p = path.join(target, '.windsurf', 'rules', 'rcode-prefer-do.mdc');
      fs.mkdirSync(path.dirname(p), { recursive: true });
      writeFileAtomic(p, content);
      results.windsurf = { action: 'written' };
    } catch (err) {
      results.windsurf = { action: 'skipped-error', error: err.message };
    }
  }

  return results;
}

/**
 * Ensure .git/hooks/pre-commit includes the rcode-managed block that auto-syncs
 * state.json when .planning/ or .rcode/brain/sources.yaml files change.
 *
 * Idempotent via sentinels — existing user hook content is preserved.
 * Respects opts.gitHooks: false → skip entirely (--no-git-hooks flag).
 *
 * Returns: { action: 'created' | 'appended' | 'already-present' | 'skipped-no-git' | 'skipped-flag' | 'skipped-error' }
 */
function ensureRcodePreCommitHook(target, options = {}) {
  if (options.gitHooks === false) return { action: 'skipped-flag' };

  const gitDir = path.join(target, '.git');
  if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) {
    return { action: 'skipped-no-git' };
  }

  const BEGIN = '# ===== rcode-managed pre-commit block =====';
  const END   = '# ===== end rcode pre-commit block =====';

  const BLOCK = [
    '',
    BEGIN,
    '# Auto-syncs .rcode/state.json when planning files change.',
    '# Added by rcode install — safe to re-run (idempotent).',
    'if git diff --cached --name-only | grep -qE "^\\.planning/|^\\.rcode/brain/sources\\.yaml$"; then',
    '  if [ -x .rcode/bin/rcode-tools.cjs ]; then',
    '    # Never silence this. A swallowed sync is how a project reaches 35',
    '    # executed sprints with executions:0 and nobody is told.',
    '    if ! _rcode_sync=$(node .rcode/bin/rcode-tools.cjs state sync --from-disk 2>&1); then',
    '      echo "rcode: state sync --from-disk failed (commit continues):" >&2',
    '      echo "$_rcode_sync" | tail -3 >&2',
    '    fi',
    '    git add .rcode/state.json 2>/dev/null || true',
    '  fi',
    'fi',
    END,
    '',
  ].join('\n');

  const hooksDir = path.join(gitDir, 'hooks');
  const hookPath = path.join(hooksDir, 'pre-commit');

  try {
    fs.mkdirSync(hooksDir, { recursive: true });

    if (!fs.existsSync(hookPath)) {
      writeFileAtomic(hookPath, `#!/bin/sh\n${BLOCK}`, { mode: 0o755 });
      return { action: 'created' };
    }

    const existing = fs.readFileSync(hookPath, 'utf8');

    function spliceBlock(text, newBlock) {
      const start = text.indexOf(BEGIN);
      if (start < 0) return null;
      const endIdx = text.indexOf(END, start);
      // If BEGIN exists but END is missing, strip from BEGIN to EOF and rewrite.
      if (endIdx < 0) {
        let sliceStart = start;
        if (sliceStart > 0 && text[sliceStart - 1] === '\n') sliceStart -= 1;
        return text.slice(0, sliceStart) + newBlock;
      }
      let sliceStart = start;
      if (sliceStart > 0 && text[sliceStart - 1] === '\n') sliceStart -= 1;
      let sliceEnd = endIdx + END.length;
      if (text[sliceEnd] === '\n') sliceEnd += 1;
      return text.slice(0, sliceStart) + newBlock + text.slice(sliceEnd);
    }

    if (existing.includes(BEGIN)) {
      const rewritten = spliceBlock(existing, BLOCK);
      if (rewritten !== null && rewritten !== existing) {
        writeFileAtomic(hookPath, rewritten, { mode: 0o755 });
        return { action: 'updated' };
      }
      return { action: 'already-present' };
    }

    writeFileAtomic(hookPath, existing + BLOCK, { mode: 0o755 });
    return { action: 'appended' };
  } catch (err) {
    return { action: 'skipped-error', error: err.message };
  }
}

/**
 * P0-04/P0-06: install the rcode-managed pre-push block into .git/hooks/pre-push. A push then needs a
 * human-created approval bound to this branch and commit (`rcode-hooks approve-push`). Same marker/splice
 * conventions as the pre-commit block; idempotent; an existing user hook is appended to, never replaced.
 * The block fails OPEN when rcode or node is missing so it can never brick `git push`. A human who really
 * wants to bypass uses `git push --no-verify`; the bash-guard forbids that for agents.
 */
function ensureRcodePrePushHook(target, options = {}) {
  if (options.gitHooks === false) return { action: 'skipped-flag' };
  const gitDir = path.join(target, '.git');
  if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) return { action: 'skipped-no-git' };

  const BEGIN = '# ===== rcode-managed pre-push block =====';
  const END = '# ===== end rcode pre-push block =====';
  const BLOCK = [
    '',
    BEGIN,
    '# A push needs a human-created approval bound to this branch + commit:',
    '#   node .rcode/bin/rcode-hooks.cjs approve-push',
    '# Added by rcode install; safe to re-run. Skipped silently if rcode/node is not present.',
    'if [ -f .rcode/bin/rcode-hooks.cjs ] && command -v node >/dev/null 2>&1; then',
    '  node .rcode/bin/rcode-hooks.cjs pre-push || exit 1',
    'fi',
    END,
    '',
  ].join('\n');

  const hookPath = path.join(gitDir, 'hooks', 'pre-push');
  try {
    fs.mkdirSync(path.dirname(hookPath), { recursive: true });
    if (!fs.existsSync(hookPath)) { writeFileAtomic(hookPath, `#!/bin/sh\n${BLOCK}`, { mode: 0o755 }); return { action: 'created' }; }
    const existing = fs.readFileSync(hookPath, 'utf8');
    const start = existing.indexOf(BEGIN);
    if (start >= 0) {
      const endIdx = existing.indexOf(END, start);
      let lo = start; if (lo > 0 && existing[lo - 1] === '\n') lo -= 1;
      let hi = endIdx < 0 ? existing.length : endIdx + END.length; if (existing[hi] === '\n') hi += 1;
      const rewritten = existing.slice(0, lo) + BLOCK + existing.slice(hi);
      if (rewritten === existing) return { action: 'already-present' };
      writeFileAtomic(hookPath, rewritten, { mode: 0o755 });
      return { action: 'updated' };
    }
    writeFileAtomic(hookPath, existing + BLOCK, { mode: 0o755 });
    return { action: 'appended' };
  } catch (err) { return { action: 'skipped-error', error: err.message }; }
}

/**
 * Remove the rcode-managed pre-push block. Deletes the file only when nothing but a shebang remains.
 * Returns 'removed' | 'stripped' | 'unchanged' | 'skipped'.
 */
function removeRcodePrePushHook(cwd) {
  const hookPath = path.join(cwd, '.git', 'hooks', 'pre-push');
  let content;
  try { content = fs.readFileSync(hookPath, 'utf8'); } catch { return 'skipped'; }
  const BEGIN = '# ===== rcode-managed pre-push block =====';
  const END = '# ===== end rcode pre-push block =====';
  const startIdx = content.indexOf(BEGIN);
  if (startIdx < 0) return 'unchanged';
  const endIdx = content.indexOf(END, startIdx);
  if (endIdx < 0) return 'unchanged'; // malformed: leave it
  let lo = startIdx; if (lo > 0 && content[lo - 1] === '\n') lo--;
  let hi = endIdx + END.length; if (content[hi] === '\n') hi++;
  const stripped = content.slice(0, lo) + content.slice(hi);
  const remnant = stripped.trim();
  try {
    if (remnant === '' || remnant === '#!/bin/sh' || remnant === '#!/bin/bash') { fs.unlinkSync(hookPath); return 'removed'; }
    writeFileAtomic(hookPath, stripped, { mode: 0o755 });
    return 'stripped';
  } catch { return 'skipped'; }
}

/**
 * P0-06 (uninstall): remove ONLY rcode-owned hook entries (any command that runs rcode-hooks.cjs, the
 * same test install uses) from <target>/.claude/settings.json. Everything else (the user's hooks,
 * permissions, other keys, key order) is preserved. Containers that BECOME empty because of the
 * removal are dropped; containers that were already empty are left alone. The file is backed up next
 * to itself first. Returns { action, removed }.
 */
function removeRcodeSettingsHooks(target) {
  const settingsPath = path.join(target, '.claude', 'settings.json');
  let raw;
  try { raw = fs.readFileSync(settingsPath, 'utf8'); } catch { return { action: 'absent', removed: 0 }; }
  let settings;
  try { settings = JSON.parse(raw); } catch { return { action: 'skipped-unparseable', removed: 0 }; }
  if (!settings || typeof settings !== 'object' || !settings.hooks || typeof settings.hooks !== 'object') return { action: 'no-hooks', removed: 0 };

  const isRcode = (h) => h && typeof h.command === 'string' && h.command.includes('rcode-hooks.cjs');
  let removed = 0;
  for (const [type, blocks] of Object.entries(settings.hooks)) {
    if (!Array.isArray(blocks)) continue;
    const kept = [];
    for (const block of blocks) {
      if (!block || !Array.isArray(block.hooks)) { kept.push(block); continue; }
      const before = block.hooks.length;
      block.hooks = block.hooks.filter((h) => !isRcode(h));
      const n = before - block.hooks.length;
      removed += n;
      if (n > 0 && block.hooks.length === 0) continue; // emptied by us: drop the container
      kept.push(block);
    }
    if (kept.length === 0 && blocks.length > 0) delete settings.hooks[type]; else settings.hooks[type] = kept;
  }
  if (removed === 0) return { action: 'none-found', removed: 0 };
  if (Object.keys(settings.hooks).length === 0) delete settings.hooks;

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(`${settingsPath}.rcode-uninstall-${stamp}.bak`, raw);
  writeFileAtomic(settingsPath, JSON.stringify(settings, null, 2) + '\n');
  return { action: 'removed', removed, backup: `.claude/settings.json.rcode-uninstall-${stamp}.bak` };
}

/**
 * P0-06 (uninstall): remove the rcode-managed rule block (BEGIN..END markers) from a markdown file,
 * keeping every other byte. A file that held nothing else is deleted; otherwise it is backed up next to
 * itself first. Returns { action }.
 */
function removeManagedRuleBlock(file) {
  const BEGIN = '<!-- ===== rcode-managed rule block';
  const END = '<!-- ===== end rcode-managed rule block ===== -->';
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { action: 'absent' }; }
  const start = text.indexOf(BEGIN);
  if (start === -1) return { action: 'none-found' };
  const endIdx = text.indexOf(END, start);
  if (endIdx === -1) return { action: 'skipped-unterminated' }; // never guess where a block ends
  let sliceEnd = endIdx + END.length;
  if (text[sliceEnd] === '\n') sliceEnd++;
  let before = text.slice(0, start);
  // The installer separated the block from user text with a blank line; take that one blank line with it.
  before = before.replace(/\n{2,}$/, '\n');
  const next = before + text.slice(sliceEnd);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (next.trim() === '') { fs.unlinkSync(file); return { action: 'deleted-empty' }; }
  fs.writeFileSync(`${file}.rcode-uninstall-${stamp}.bak`, text);
  writeFileAtomic(file, next);
  return { action: 'removed', backup: `${path.basename(file)}.rcode-uninstall-${stamp}.bak` };
}

module.exports = {
  resolveCommitPlanning,
  resolveEnableHooks,
  ensureRcodeSettingsHooks,
  ensureRcodeGitignore,
  spliceMarkedBlockIntoFile,
  ensureRcodePreferredCommandRule,
  ensureRcodePreCommitHook,
  removeRcodeSettingsHooks,
  removeManagedRuleBlock,
  ensureRcodePrePushHook,
  removeRcodePrePushHook,
};
