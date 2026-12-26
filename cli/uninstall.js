/**
 * orva uninstall — remove orva from the current project.
 *
 * Cleanly removes:
 *   - .claude/skills/orva-*             (phrase-activated skills)
 *   - .claude/commands/orva/             (slash commands)
 *   - .claude/agents/orva-*.md           (v2 subagents: sadiq, waleed, yousef, zayd, etc.)
 *   - .cursor/rules/orva-*.mdc           (cursor rules)
 *   - .windsurf/rules/orva-*.mdc         (windsurf rules)
 *   - .antigravity/agents/orva-*         (antigravity agents)
 *   - orva section in AGENTS.md     (appended section only — file preserved)
 *   - .orva/                             (ONLY if user explicitly confirms — contains project state)
 *
 * Default: interactive preview → confirmation → delete.
 *
 * Flags:
 *   --editor=claude|cursor|windsurf|antigravity|all   Limit scope
 *   --keep-state                                      Never touch .orva/
 *   --delete-state                                    Also delete .orva/ (skip prompt)
 *   --purge / --all                                   Wipe everything — editor files,
 *                                                       .orva/, .planning/, gitignore block.
 *                                                       Use when you want /orva-init to
 *                                                       report "fresh" on next install.
 *   --yes / -y                                        Skip the main confirmation
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { askConfirm, PromptAbortError } = require('./lib/prompts.cjs');
const { writeFileAtomic, safeRmSync } = require('./lib/fsutil.cjs');
const { removeOrvaSettingsHooks, removeManagedRuleBlock, removeOrvaPrePushHook } = require('./lib/install-hooks.cjs');

function parseArgs(args) {
  const opts = {
    editor: null,           // null = all
    keepState: false,       // if true, never delete .orva/
    deleteState: false,     // if true, delete .orva/ without prompting
    yes: false,             // skip the main confirmation
    purge: false,           // wipe everything: editor files + .orva/ + .planning/ + gitignore block
  };
  for (const arg of args) {
    if (arg.startsWith('--editor=')) {
      opts.editor = arg.slice('--editor='.length);
    } else if (arg === '--keep-state') {
      opts.keepState = true;
    } else if (arg === '--delete-state') {
      opts.deleteState = true;
    } else if (arg === '--yes' || arg === '-y') {
      opts.yes = true;
    } else if (arg === '--purge' || arg === '--all') {
      // --purge implies --delete-state and removes .planning/ + gitignore block.
      // Use this when you want a clean slate so /orva-init reports "fresh" next time.
      opts.purge = true;
      opts.deleteState = true;
    }
  }
  return opts;
}

/**
 * #382 — Local overrides: files matching <name>.local.md (or .local.mdc /
 * .local.json / etc.) are user-managed. The uninstaller never removes them
 * — they survive both regular uninstall AND --purge. Users can customize
 * an agent voice / skill / command by creating a .local.md sibling, knowing
 * it'll persist across updates and uninstalls.
 */
function isLocalOverride(name) {
  return /\.local\.(md|mdc|json|yaml|yml|toml|js|ts)$/.test(name);
}

/**
 * Strip the orva-managed block from a .gitignore string.
 *
 * Pure function (no fs) so it can be unit-tested independently. Issue #684
 * fixed the over-broad legacy regex; this helper centralises the logic so
 * any future shape change has exactly one site to update.
 *
 * Both supported shapes require BOTH the opener AND the closer to match —
 * user comments starting with "# orva" are safe.
 */
function stripOrvaGitignoreBlock(text) {
  return text
    // Current shape (install.js BEGIN/END markers — exact match).
    .replace(/\n?# ===== orva-managed gitignore block[\s\S]*?# ===== end orva-managed gitignore block =====\n?/g, '\n')
    // Legacy >>> / <<< fenced shape.
    .replace(/\n?# >>> orva >>>[\s\S]*?# <<< orva <<<\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

/**
 * Strip the orva-managed block from .git/hooks/pre-commit.
 * Removes the file entirely when only the shebang + orva block remain.
 * Returns 'removed' | 'stripped' | 'unchanged' | 'skipped'.
 */
function cleanOrvaPreCommitHook(cwd) {
  const hookPath = path.join(cwd, '.git', 'hooks', 'pre-commit');
  if (!fs.existsSync(hookPath)) return 'skipped';

  const BEGIN = '# ===== orva-managed pre-commit block =====';
  const END   = '# ===== end orva pre-commit block =====';

  let content;
  try { content = fs.readFileSync(hookPath, 'utf8'); } catch { return 'skipped'; }

  if (!content.includes(BEGIN)) return 'unchanged';

  const startIdx = content.indexOf(BEGIN);
  const endIdx = content.indexOf(END, startIdx);
  if (endIdx < 0) return 'unchanged'; // malformed — leave it

  // Trim the newline that precedes BEGIN and the newline that follows END
  let lo = startIdx;
  if (lo > 0 && content[lo - 1] === '\n') lo--;
  let hi = endIdx + END.length;
  if (hi < content.length && content[hi] === '\n') hi++;

  const stripped = content.slice(0, lo) + content.slice(hi);

  // If only a shebang (or blank) remains, remove the whole file
  const remnant = stripped.trim();
  if (remnant === '' || remnant === '#!/bin/sh' || remnant === '#!/bin/bash') {
    try { fs.unlinkSync(hookPath); return 'removed'; } catch { return 'skipped'; }
  }

  try {
    writeFileAtomic(hookPath, stripped, { mode: 0o755 });
    return 'stripped';
  } catch { return 'skipped'; }
}

/**
 * Remove the orva slash-router hook entry from a CLI hooks JSON file
 * (codex: ~/.codex/hooks.json UserPromptSubmit, antigravity:
 * ~/.gemini/antigravity/settings.json UserPrompt) while preserving every
 * other entry (herdr's, the user's). Matches the router by command substring.
 * Idempotent + guarded: missing/unparseable files are no-ops.
 * Returns 'removed' | 'unchanged' | 'skipped'.
 */
function removeSlashRouterHook(jsonPath, eventKey) {
  if (!fs.existsSync(jsonPath)) return 'skipped';
  let root;
  try { root = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch { return 'skipped'; }
  if (!root || typeof root !== 'object' || !root.hooks || !Array.isArray(root.hooks[eventKey])) {
    return 'unchanged';
  }
  const before = root.hooks[eventKey].length;
  root.hooks[eventKey] = root.hooks[eventKey].filter(group =>
    !(Array.isArray(group?.hooks) &&
      group.hooks.some(h => typeof h?.command === 'string' && h.command.includes('orva-slash-router.cjs'))),
  );
  if (root.hooks[eventKey].length === before) return 'unchanged';
  // Drop the event key entirely if it is now empty, to leave a tidy file.
  if (root.hooks[eventKey].length === 0) delete root.hooks[eventKey];
  try {
    writeFileAtomic(jsonPath, JSON.stringify(root, null, 2) + '\n');
    return 'removed';
  } catch { return 'skipped'; }
}

/**
 * Walk a directory and remove all files/subdirs whose name matches a predicate.
 * Returns the number of entries removed. Always skips local overrides (#382).
 */
function removeMatching(dir, predicate) {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  // Issue #688: project root for symlink-traversal guard. Anything we
  // remove from inside the project must resolve to within the project.
  const projectRoot = path.resolve(process.cwd());
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (isLocalOverride(entry.name)) continue; // #382 — never remove user overrides
    if (!predicate(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const result = safeRmSync(full, projectRoot);
    if (!result.ok && result.reason === 'outside-root') {
      console.log(`   ⚠ refused to remove ${full} — symlink resolves outside project root`);
      continue;
    }
    count++;
  }
  return count;
}

/**
 * Remove a directory only if it is completely empty. Safe — will never
 * delete user content. Returns true if removed.
 */
function rmdirIfEmpty(dir) {
  if (!fs.existsSync(dir)) return false;
  try {
    if (fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
      return true;
    }
  } catch {
    // ignore — could be a file, permission error, etc.
  }
  return false;
}

/**
 * Cascade `rmdirIfEmpty` upward through a list of paths.
 * Order matters: pass innermost first so each parent has a chance to
 * become empty after its child is removed.
 *
 * Never touches `.orva/` — that's managed separately by the state
 * preservation flow.
 */
function cleanupEmptyDirs(cwd, relPaths) {
  for (const rel of relPaths) {
    rmdirIfEmpty(path.join(cwd, rel));
  }
}

/**
 * Build the plan of what would be removed, without actually removing anything.
 * Returns an object with per-editor counts and a list of absolute paths.
 */
function buildPlan(cwd, editors) {
  const plan = {
    claude: { skills: [], commands: [], agents: [], agentsRulesDir: false },
    cursor: [],
    windsurf: [],
    antigravity: [],
    gemini: [],   // #706 — added when --editor=gemini or --editor=all
    vscode: [],   // #706 — vscode marker dir cleanup (commands share .claude/)
    agentsMd: null, // null = no section; 'present' = section present
    stateDir: null, // null = missing; { files: N } = present
    planningDir: null, // null = missing; { files: N } = present
  };

  // Issue #706: vscode and gemini are in SUPPORTED_IDES but uninstall.js had
  // no branches for them. vscode shares .claude/ for commands+agents+skills
  // — fold into the claude branch. gemini has its own .gemini/orva/ tree.
  if (editors.includes('vscode')) {
    if (!editors.includes('claude')) editors.push('claude'); // share scan
    const markerDir = path.join(cwd, '.vscode/orva');
    if (fs.existsSync(markerDir)) plan.vscode.push('.vscode/orva');
  }

  if (editors.includes('claude')) {
    const skillsDir = path.join(cwd, '.claude/skills');
    if (fs.existsSync(skillsDir)) {
      plan.claude.skills = fs
        .readdirSync(skillsDir)
        .filter((name) => name.startsWith('orva-') || isKnownSkillName(name));
    }
    // Collect commands from vscode-style subdir (.claude/commands/orva/) and
    // claude-style root-level files (.claude/commands/orva-*.md).
    const commandsSubdir = path.join(cwd, '.claude/commands/orva');
    if (fs.existsSync(commandsSubdir)) {
      plan.claude.commands = fs.readdirSync(commandsSubdir);
    }
    const commandsRoot = path.join(cwd, '.claude/commands');
    if (fs.existsSync(commandsRoot)) {
      const rootFiles = fs.readdirSync(commandsRoot)
        .filter(f => f.startsWith('orva-') && (f.endsWith('.md') || f.endsWith('.mdc')));
      plan.claude.commands = [...plan.claude.commands, ...rootFiles];
    }
    // v2 installs agents to .claude/agents/orva-*.md — scan for them
    const agentsDir = path.join(cwd, '.claude/agents');
    if (fs.existsSync(agentsDir)) {
      const agentFiles = fs.readdirSync(agentsDir);
      plan.claude.agents = agentFiles
        .filter((name) => name.startsWith('orva-') && name.endsWith('.md'));
      // Stale pre-rebrand rihal-*.md twins never get removed otherwise (#991)
      plan.claude.agents = [
        ...plan.claude.agents,
        ...agentFiles.filter((name) => name.startsWith('rihal-') && name.endsWith('.md')),
      ];
    }
    // Installer copies orva/agents/rules/ tree → .claude/agents/rules/ (#876)
    if (fs.existsSync(path.join(cwd, '.claude/agents/rules'))) {
      plan.claude.agentsRulesDir = true;
    }
  }

  if (editors.includes('cursor')) {
    const cursorDir = path.join(cwd, '.cursor/rules');
    if (fs.existsSync(cursorDir)) {
      plan.cursor = fs
        .readdirSync(cursorDir)
        // 'orva' matches the .cursor/rules/orva/ subdir installed by the cursor IDE path (#876)
        .filter((name) => name.startsWith('orva-') || name === 'orva.mdc' || name === 'orva-method.mdc' || name === 'orva');
    }
  }

  if (editors.includes('windsurf')) {
    const windsurfDir = path.join(cwd, '.windsurf/rules');
    if (fs.existsSync(windsurfDir)) {
      plan.windsurf = fs
        .readdirSync(windsurfDir)
        .filter((name) => name.startsWith('orva-') || name === 'orva.mdc' || name === 'orva-method.mdc');
    }
  }

  if (editors.includes('antigravity')) {
    const agDir = path.join(cwd, '.antigravity/agents');
    if (fs.existsSync(agDir)) {
      plan.antigravity = fs
        .readdirSync(agDir)
        .filter((name) => name.startsWith('orva-'));
    }
  }

  if (editors.includes('gemini')) {
    // #706 — gemini installs to .gemini/orva/{agents,commands}
    for (const sub of ['agents', 'commands']) {
      const dir = path.join(cwd, '.gemini', 'orva', sub);
      if (fs.existsSync(dir)) {
        for (const name of fs.readdirSync(dir)) {
          if (name.startsWith('orva-') || name.endsWith('.md')) {
            plan.gemini.push(path.join('.gemini/orva', sub, name));
          }
        }
      }
    }
  }

  // Check AGENTS.md for orva section
  const agentsMdPath = path.join(cwd, 'AGENTS.md');
  if (fs.existsSync(agentsMdPath)) {
    const content = fs.readFileSync(agentsMdPath, 'utf8');
    if (content.includes('## orva Agents (installed)') || content.includes('## orva Method Agents (installed)')) {
      plan.agentsMd = 'present';
    }
  }

  // Check .orva/ state directory
  const orvaDir = path.join(cwd, '.orva');
  if (fs.existsSync(orvaDir)) {
    let fileCount = 0;
    function countFiles(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) countFiles(path.join(dir, entry.name));
        else fileCount++;
      }
    }
    try { countFiles(orvaDir); } catch {}
    plan.stateDir = { files: fileCount };
  }

  return plan;
}

/**
 * Names of action-skill directories the installer places under .claude/skills/.
 *
 * Issue #693: this used to be a hardcoded array of 23 names that drifted from
 * the source the moment anyone added or removed a skill in `orva/skills/`.
 * We now derive it from the package's own manifest (cli/lib/manifest.cjs)
 * with a static fallback for the rare case where the manifest module isn't
 * resolvable from the uninstall context.
 */
function discoverKnownActionSkills() {
  try {
    const { readPackageManifest } = require('./lib/manifest.cjs');
    const packageRoot = path.resolve(__dirname, '..');
    const pkg = readPackageManifest(packageRoot);
    if (pkg && pkg.actions instanceof Set && pkg.actions.size > 0) {
      return Array.from(pkg.actions);
    }
  } catch { /* fall through to static list */ }
  // Static fallback — kept minimal, only the names that don't start with
  // 'orva-' would actually need this list since we already match
  // 'orva-*' via prefix. This is defensive only.
  return [];
}
const KNOWN_ACTION_SKILLS = discoverKnownActionSkills();

function isKnownSkillName(name) {
  return KNOWN_ACTION_SKILLS.includes(name);
}

/**
 * Build the list of files/dirs (relative to cwd) that the uninstall plan
 * will delete or mutate. Used to feed `tar --files-from=-`.
 *
 * @param {object} plan — uninstall plan
 * @param {string} cwd — project root
 * @param {object} [options]
 * @param {boolean} [options.purge=false] — when true, also include .orva/
 *   and .planning/ in the backup so --purge users can recover state.json,
 *   decisions, and planning artifacts. Issue #683.
 */
function planToPathList(plan, cwd, options = {}) {
  const paths = [];

  for (const name of plan.claude.skills) {
    paths.push(path.join('.claude/skills', name));
  }
  // Issue #704: claude IDE installs slash commands as flat
  // .claude/commands/orva-*.md files (post-#697 layout). The previous
  // backup only added the legacy '.claude/commands/orva' subdir, so on
  // any modern claude install the tarball was missing every slash command.
  // Add each flat file individually if present, plus the legacy subdir.
  for (const name of plan.claude.commands) {
    // plan.claude.commands holds entries from BOTH layouts:
    //   - 'orva-foo.md' (claude flat)
    //   - 'foo.md' (vscode subdir)
    // Disambiguate by the orva- prefix.
    if (name.startsWith('orva-') && name.endsWith('.md')) {
      paths.push(path.join('.claude/commands', name));
    }
  }
  // Legacy vscode-style subdir is added once if any subdir entries exist.
  const hasSubdirCommand = plan.claude.commands.some(n => !n.startsWith('orva-'));
  if (hasSubdirCommand) {
    paths.push('.claude/commands/orva');
  }
  for (const name of plan.claude.agents) {
    paths.push(path.join('.claude/agents', name));
  }
  if (plan.claude.agentsRulesDir) {
    paths.push('.claude/agents/rules');
  }
  for (const name of plan.cursor) {
    paths.push(path.join('.cursor/rules', name));
  }
  for (const name of plan.windsurf) {
    paths.push(path.join('.windsurf/rules', name));
  }
  for (const name of plan.antigravity) {
    paths.push(path.join('.antigravity/agents', name));
  }
  // #706 — gemini paths are already relative (built that way in buildPlan).
  if (Array.isArray(plan.gemini)) {
    for (const rel of plan.gemini) paths.push(rel);
  }
  if (Array.isArray(plan.vscode)) {
    for (const rel of plan.vscode) paths.push(rel);
  }
  // AGENTS.md is mutated (stripped), not deleted — but we back it up so the
  // user can restore the stripped content.
  if (plan.agentsMd && fs.existsSync(path.join(cwd, 'AGENTS.md'))) {
    paths.push('AGENTS.md');
  }

  // Issue #683: --purge wipes .orva/ AND .planning/ but the backup never
  // included them. User loses state.json, decisions, planning artifacts with
  // no recovery. Add them when purging — but EXCLUDE .orva/backups/ itself
  // (we'd be writing into the dir we're tar-ing).
  if (options.purge) {
    const orvaDir = path.join(cwd, '.orva');
    if (fs.existsSync(orvaDir)) {
      // Walk one level deep and add everything except backups/
      try {
        for (const entry of fs.readdirSync(orvaDir)) {
          if (entry === 'backups') continue;
          paths.push(path.join('.orva', entry));
        }
      } catch { /* fall through; ok=false from tar will warn */ }
    }
    if (fs.existsSync(path.join(cwd, '.planning'))) {
      paths.push('.planning');
    }
  }

  return paths;
}

/**
 * Create a timestamped tar.gz backup of all files the uninstall will touch.
 *
 * Returns { ok, path, warning } — ok=false means we couldn't write a backup
 * (tar missing, no paths, etc.); the caller should warn the user but may
 * still proceed since the user already confirmed the destructive action.
 */
function createBackup(cwd, plan, options = {}) {
  // Tar entry names are always '/'-separated; on Windows planToPathList
  // produces '\'-joined paths that bsdtar may store verbatim. Normalize so
  // the archive (and any `tar -tzf` consumer) sees portable paths.
  const paths = planToPathList(plan, cwd, { purge: options.purge === true })
    .map((p) => p.split(path.sep).join('/'));
  if (paths.length === 0) {
    return { ok: false, warning: 'nothing to back up' };
  }

  // tar must exist. On Linux/macOS it's always available; Windows without
  // WSL may not have it — warn and skip there.
  const tarCheck = spawnSync('tar', ['--version'], { stdio: 'ignore' });
  if (tarCheck.status !== 0) {
    return { ok: false, warning: 'tar not available on this system' };
  }

  // Issue #683: when --purge wipes .orva/, a backup written into
  // .orva/backups/ would be deleted moments later. Write to a sibling
  // .orva-backups/ at the project root instead so the backup survives.
  // For non-purge runs, keep the historical .orva/backups/ location.
  const backupsDir = options.purge
    ? path.join(cwd, '.orva-backups')
    : path.join(cwd, '.orva/backups');
  try {
    fs.mkdirSync(backupsDir, { recursive: true });
  } catch (err) {
    return { ok: false, warning: `could not create ${path.relative(cwd, backupsDir)}/: ${err.message}` };
  }

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupFile = path.join(backupsDir, `uninstall-${ts}.tgz`);
  const backupRel = path.relative(cwd, backupFile);

  // Feed file list via stdin; tar -T - reads NUL or newline-separated paths.
  // We pass them newline-separated and use --files-from=- (GNU tar) which is
  // equivalent to -T -.
  const result = spawnSync(
    'tar',
    ['-czf', backupFile, '-C', cwd, '--files-from=-'],
    {
      input: paths.join('\n') + '\n',
      encoding: 'utf8',
    }
  );

  if (result.status !== 0) {
    return {
      ok: false,
      warning: `tar exited ${result.status}: ${(result.stderr || '').trim()}`,
    };
  }

  return { ok: true, path: backupRel };
}

/**
 * Remove the orva section from AGENTS.md without deleting the whole file.
 * The section starts with `## orva Agents (installed)` or the older
 * `## orva Method Agents (installed)` header and ends at either EOF or the
 * next `## ` top-level heading.
 */
function stripOrvaFromAgentsMd(agentsMdPath) {
  if (!fs.existsSync(agentsMdPath)) return false;
  let content = fs.readFileSync(agentsMdPath, 'utf8');
  let changed = false;

  // Match the orva section and everything until the next `## ` or EOF
  const patterns = [
    /\n*---\n+## orva Agents \(installed\)[\s\S]*?(?=\n## |\n*$)/,
    /\n*---\n+## orva Method Agents \(installed\)[\s\S]*?(?=\n## |\n*$)/,
    /\n*## orva Agents \(installed\)[\s\S]*?(?=\n## |\n*$)/,
    /\n*## orva Method Agents \(installed\)[\s\S]*?(?=\n## |\n*$)/,
  ];

  for (const pattern of patterns) {
    if (pattern.test(content)) {
      content = content.replace(pattern, '');
      changed = true;
    }
  }

  if (changed) {
    // Clean up any trailing `---` that's now alone
    content = content.replace(/\n---\n+$/, '\n');
    // Atomic so a Ctrl+C mid-strip can't truncate the user's AGENTS.md.
    writeFileAtomic(agentsMdPath, content);
  }
  return changed;
}

module.exports = async function uninstall(args) {
  try {
    return await runUninstall(args);
  } catch (err) {
    if (err instanceof PromptAbortError) {
      console.log(`\n❌ Uninstall cancelled — ${err.message}.`);
      process.exit(0);
    }
    throw err;
  }
};

async function runUninstall(args) {
  const opts = parseArgs(args);
  const cwd = process.cwd();

  // Issue #693 + #697 (W4.3): keep the IDE list in sync with the installer
  // by importing the single source of truth. Adding an IDE to install.js
  // SUPPORTED_IDES is now the only edit needed for parity.
  const { SUPPORTED_IDES } = require('./install.js');
  const editors = opts.editor
    ? (opts.editor === 'all' ? Array.from(SUPPORTED_IDES) : [opts.editor])
    : Array.from(SUPPORTED_IDES);

  console.log(`\n🕌 orva — Uninstall\n`);
  console.log(`   Project: ${cwd}`);
  console.log(`   Scope:   ${editors.join(', ')}`);
  console.log();

  // Fast path: is orva installed here at all? Check our own marker
  // (.orva/config.yaml) + any editor install trace. If nothing, exit cleanly
  // with a clear message so users don't wonder "did it work?"
  // (Was checking config.json — a long-standing typo since the installer
  // writes config.yaml. The check still worked thanks to the editor-files
  // fallback, but a project with .orva/ and no editor files would falsely
  // report "not installed".)
  const hasConfig = fs.existsSync(path.join(cwd, '.orva/config.yaml'))
    || fs.existsSync(path.join(cwd, '.orva/config.json'));
  const hasAnyEditorFiles =
    fs.existsSync(path.join(cwd, '.claude/skills')) ||
    fs.existsSync(path.join(cwd, '.cursor/rules')) ||
    fs.existsSync(path.join(cwd, '.windsurf/rules')) ||
    fs.existsSync(path.join(cwd, '.antigravity/agents'));
  if (!hasConfig && !hasAnyEditorFiles) {
    console.log(`\n❌ orva is not installed in this directory.`);
    console.log(`   Nothing to uninstall.`);
    console.log();
    console.log(`   To install: orva install`);
    console.log();
    return;
  }

  // Build the plan
  const plan = buildPlan(cwd, editors);

  const totalSkills = plan.claude.skills.length;
  const totalCommands = plan.claude.commands.length;
  const totalCursor = plan.cursor.length;
  const totalWindsurf = plan.windsurf.length;
  const totalAG = plan.antigravity.length;
  const totalAgents = plan.claude.agents.length;
  const totalItems = totalSkills + totalCommands + totalAgents + totalCursor + totalWindsurf + totalAG;

  // Edge case: install traces exist but no actual files match our patterns
  // (e.g. user manually deleted orva files but left dirs). Exit clean.
  if (totalItems === 0 && !plan.agentsMd && !plan.stateDir) {
    console.log(`\n❌ No orva files found to remove.`);
    console.log(`   The install markers are present but all files have already been deleted.`);
    console.log();
    return;
  }

  console.log(`What will be removed:\n`);
  if (editors.includes('claude')) {
    console.log(`   Claude Code`);
    console.log(`     .claude/skills/ (orva-*):    ${totalSkills} skills`);
    console.log(`     .claude/commands/orva/:      ${totalCommands} slash commands`);
    console.log(`     .claude/agents/orva-*.md:    ${totalAgents} agents`);
  }
  if (editors.includes('cursor')) {
    console.log(`   Cursor`);
    console.log(`     .cursor/rules/orva-*.mdc:    ${totalCursor} rules`);
  }
  if (editors.includes('windsurf')) {
    console.log(`   Windsurf`);
    console.log(`     .windsurf/rules/orva-*.mdc:  ${totalWindsurf} rules`);
  }
  if (editors.includes('antigravity')) {
    console.log(`   Antigravity`);
    console.log(`     .antigravity/agents/orva-*:  ${totalAG} agents`);
  }
  if (plan.agentsMd) {
    console.log(`   AGENTS.md`);
    console.log(`     orva section will be stripped (file preserved)`);
  }
  if (plan.stateDir) {
    console.log();
    console.log(`⚠️  .orva/ state directory detected`);
    console.log(`   Contains ${plan.stateDir.files} files (phases, decisions, progress, artifacts)`);
    console.log(`   This is YOUR PROJECT DATA — not the skill files.`);
    if (opts.deleteState) {
      console.log(`   → Will be DELETED (--delete-state flag)`);
    } else if (opts.keepState) {
      console.log(`   → Will be KEPT (--keep-state flag)`);
    } else {
      console.log(`   → Will ask separately after the main confirmation.`);
    }
  }
  console.log();

  // Main confirmation (skills + commands + rules + AGENTS.md section)
  if (!opts.yes) {
    const proceed = await askConfirm(
      `Proceed with removing ${totalItems} skill/command files${plan.agentsMd ? ' + AGENTS.md section' : ''}? [y/N] `,
      { default: 'n' },
    );
    if (!proceed) {
      console.log(`\n❌ Aborted. Nothing was removed.`);
      return;
    }
  }

  // Create a timestamped backup before doing anything destructive.
  // Non-fatal on failure — the user already confirmed, we just warn.
  // Issue #683: --purge backs up .orva/ and .planning/ too so users can
  // recover state.json, decisions log, and planning artifacts.
  console.log();
  const backup = createBackup(cwd, plan, { purge: opts.purge === true });
  if (backup.ok) {
    console.log(`   💾 backup created: ${backup.path}`);
    if (opts.purge) {
      console.log('      includes .orva/ and .planning/ (state, decisions, planning artifacts)');
    }
  } else {
    console.log(`   ⚠ no backup created (${backup.warning}) — continuing anyway`);
  }

  // Execute removal
  console.log();
  let removed = 0;

  if (editors.includes('claude')) {
    const skillsDir = path.join(cwd, '.claude/skills');
    const n = removeMatching(skillsDir, (name) => name.startsWith('orva-') || isKnownSkillName(name));
    removed += n;
    if (n > 0) console.log(`   ✓ removed ${n} Claude skills`);

    // Remove vscode-style subdir .claude/commands/orva/
    const commandsDir = path.join(cwd, '.claude/commands/orva');
    if (fs.existsSync(commandsDir)) {
      const r = safeRmSync(commandsDir, path.resolve(cwd));
      if (!r.ok && r.reason === 'outside-root') {
        console.log(`   ⚠ refused to remove ${commandsDir} — symlink resolves outside project root`);
      }
    }
    // Remove claude-style root-level orva-*.md files
    const commandsRoot = path.join(cwd, '.claude/commands');
    let commandsRemoved = 0;
    if (fs.existsSync(commandsRoot)) {
      for (const f of fs.readdirSync(commandsRoot)) {
        if (f.startsWith('orva-') && (f.endsWith('.md') || f.endsWith('.mdc'))) {
          fs.unlinkSync(path.join(commandsRoot, f));
          commandsRemoved++;
        }
      }
    }
    const totalCommandsRemoved = plan.claude.commands.length;
    removed += totalCommandsRemoved;
    if (totalCommandsRemoved > 0) {
      console.log(`   ✓ removed ${totalCommandsRemoved} slash commands from .claude/commands/`);
    }

    // P0-06: reverse the install's edits to files the user also owns. Only orva's own hook entries and
    // its marked rule block are removed; a backup of each edited file is left beside it.
    const hooksResult = removeOrvaSettingsHooks(cwd);
    if (hooksResult.action === 'removed') console.log(`   ✓ removed ${hooksResult.removed} orva hook entries from .claude/settings.json (backup: ${hooksResult.backup})`);
    else if (hooksResult.action === 'skipped-unparseable') console.log('   ⚠ .claude/settings.json is not valid JSON; orva hook entries were NOT removed — remove them by hand');
    const claudeMd = removeManagedRuleBlock(path.join(cwd, 'CLAUDE.md'));
    if (claudeMd.action === 'removed') console.log(`   ✓ removed the orva rule block from CLAUDE.md (backup: ${claudeMd.backup})`);
    else if (claudeMd.action === 'deleted-empty') console.log('   ✓ removed CLAUDE.md (it contained only the orva rule block)');
    else if (claudeMd.action === 'skipped-unterminated') console.log('   ⚠ CLAUDE.md has an unterminated orva block; left untouched — remove it by hand');

    // v2: .claude/agents/orva-*.md
    const agentsDir = path.join(cwd, '.claude/agents');
    const nAgents = removeMatching(agentsDir, (name) =>
      name.startsWith('orva-') && name.endsWith('.md'),
    );
    removed += nAgents;
    if (nAgents > 0) console.log(`   ✓ removed ${nAgents} Claude agents`);

    // .claude/agents/rules/ — installed by the agent-rules sub-tree (#876)
    if (plan.claude.agentsRulesDir) {
      const rulesDir = path.join(cwd, '.claude/agents/rules');
      const r = safeRmSync(rulesDir, path.resolve(cwd));
      if (r.ok && r.reason !== 'missing') {
        console.log(`   ✓ removed .claude/agents/rules/ (agent reference rules)`);
      } else if (r.reason === 'outside-root') {
        console.log(`   ⚠ refused to remove .claude/agents/rules/ — symlink resolves outside project root`);
      }
    }

    // Clean up now-empty .claude/commands and .claude/agents dirs
    try {
      if (fs.existsSync(path.join(cwd, '.claude/commands')) && fs.readdirSync(path.join(cwd, '.claude/commands')).length === 0) {
        fs.rmdirSync(path.join(cwd, '.claude/commands'));
      }
      if (fs.existsSync(agentsDir) && fs.readdirSync(agentsDir).length === 0) {
        fs.rmdirSync(agentsDir);
      }
    } catch { /* best effort */ }
  }

  if (editors.includes('cursor')) {
    const cursorDir = path.join(cwd, '.cursor/rules');
    const n = removeMatching(cursorDir, (name) =>
      name.startsWith('orva-') || name === 'orva.mdc' || name === 'orva-method.mdc' || name === 'orva',
    );
    removed += n;
    if (n > 0) console.log(`   ✓ removed ${n} Cursor rules`);
  }

  if (editors.includes('windsurf')) {
    const windsurfDir = path.join(cwd, '.windsurf/rules');
    const n = removeMatching(windsurfDir, (name) =>
      name.startsWith('orva-') || name === 'orva.mdc' || name === 'orva-method.mdc',
    );
    removed += n;
    if (n > 0) console.log(`   ✓ removed ${n} Windsurf rules`);
  }

  if (editors.includes('antigravity')) {
    const agDir = path.join(cwd, '.antigravity/agents');
    const n = removeMatching(agDir, (name) => name.startsWith('orva-'));
    removed += n;
    if (n > 0) console.log(`   ✓ removed ${n} Antigravity agents`);
  }

  // Slash-router hooks (home-dir, CLI-native). Installed only via `--global`
  // for codex/antigravity; remove the orva UserPromptSubmit/UserPrompt entry
  // from each CLI's hooks JSON, leaving herdr + other hooks intact.
  if (editors.includes('codex')) {
    const r = removeSlashRouterHook(path.join(os.homedir(), '.codex', 'hooks.json'), 'UserPromptSubmit');
    if (r === 'removed') console.log(`   ✓ removed orva slash-router hook from ~/.codex/hooks.json`);
    // Skills installed to ~/.codex/skills/orva-*/ by installCodexSkills().
    // Only orva-prefixed entries — the user's own skills and their symlinks
    // into ~/.agents/skills live in the same directory and are not ours.
    const codexSkills = path.join(os.homedir(), '.codex', 'skills');
    let removedSkills = 0;
    try {
      for (const entry of fs.readdirSync(codexSkills)) {
        if (!entry.startsWith('orva-')) continue;
        fs.rmSync(path.join(codexSkills, entry), { recursive: true, force: true });
        removedSkills++;
      }
    } catch { /* directory absent — nothing installed */ }
    if (removedSkills > 0) console.log(`   ✓ removed ${removedSkills} orva skill(s) from ~/.codex/skills/`);
  }
  if (editors.includes('antigravity')) {
    const r = removeSlashRouterHook(path.join(os.homedir(), '.gemini', 'antigravity', 'settings.json'), 'UserPrompt');
    if (r === 'removed') console.log(`   ✓ removed orva slash-router hook from ~/.gemini/antigravity/settings.json`);
  }
  // The router script + command-body copies are shared by both CLIs; remove
  // them once if either is in scope.
  if (editors.includes('codex') || editors.includes('antigravity')) {
    const home = os.homedir();
    for (const dir of [path.join(home, '.orva', 'slash-commands'), path.join(home, '.orva', 'bin')]) {
      if (fs.existsSync(dir)) {
        const rr = safeRmSync(dir, home);
        if (rr.ok) console.log(`   ✓ removed ${dir}`);
      }
    }
  }

  // #706 — gemini removal (.gemini/orva/{agents,commands})
  if (editors.includes('gemini')) {
    let n = 0;
    for (const sub of ['agents', 'commands']) {
      const dir = path.join(cwd, '.gemini', 'orva', sub);
      n += removeMatching(dir, (name) => name.startsWith('orva-') || name.endsWith('.md'));
    }
    removed += n;
    if (n > 0) console.log(`   ✓ removed ${n} Gemini files`);
  }

  // #706 — vscode marker dir cleanup. Commands+skills+agents share .claude/
  // and were already removed under the claude branch.
  if (editors.includes('vscode')) {
    const markerDir = path.join(cwd, '.vscode/orva');
    if (fs.existsSync(markerDir)) {
      const r = safeRmSync(markerDir, path.resolve(cwd));
      if (r.ok) {
        removed += 1;
        console.log(`   ✓ removed .vscode/orva/ marker`);
      }
    }
  }

  // Strip AGENTS.md section
  if (plan.agentsMd) {
    const agentsMdPath = path.join(cwd, 'AGENTS.md');
    const stripped = stripOrvaFromAgentsMd(agentsMdPath);
    if (stripped) {
      console.log(`   ✓ stripped orva section from AGENTS.md`);
    }
  }

  // Strip the orva block from .gitignore — always, not just on --purge (#876)
  const gitignorePath = path.join(cwd, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    try {
      const before = fs.readFileSync(gitignorePath, 'utf8');
      const after = stripOrvaGitignoreBlock(before);
      if (after !== before) {
        fs.writeFileSync(gitignorePath, after);
        console.log(`   ✓ stripped orva block from .gitignore`);
      }
    } catch (err) {
      console.log(`   ⚠ could not strip .gitignore block: ${err.message}`);
    }
  }

  // Remove .git/hooks/pre-commit orva block (or the whole file if orva-only) (#876)
  const hookResult = cleanOrvaPreCommitHook(cwd);
  if (hookResult === 'removed') {
    console.log(`   ✓ removed .git/hooks/pre-commit (was orva-only)`);
  } else if (hookResult === 'stripped') {
    console.log(`   ✓ stripped orva block from .git/hooks/pre-commit`);
  }

  const prePush = removeOrvaPrePushHook(cwd);
  if (prePush === 'removed') console.log('   ✓ removed .git/hooks/pre-push (was orva-only)');
  else if (prePush === 'stripped') console.log('   ✓ stripped orva block from .git/hooks/pre-push');

  // Cleanup empty editor directories left behind after removing orva-*
  // entries. Only removes dirs that are COMPLETELY empty — never touches
  // user content. Order matters: innermost first so each parent gets a
  // chance to become empty after its child is removed.
  // Not touching .orva/ — that's handled by the state preservation flow.
  cleanupEmptyDirs(cwd, [
    '.claude/skills',
    '.claude/commands',
    '.claude',
    '.cursor/rules',
    '.cursor',
    '.windsurf/rules',
    '.windsurf',
    '.antigravity/agents',
    '.antigravity',
  ]);

  // Always remove .orva/brain/ — it's pulled orva content (issue #202),
  // not user data. Refreshed by `brain pull` on next install.
  const brainDir = path.join(cwd, '.orva', 'brain');
  if (fs.existsSync(brainDir)) {
    const r = safeRmSync(brainDir, path.resolve(cwd));
    if (r.ok) {
      console.log(`   ✓ removed .orva/brain/ (pulled content, will refresh on reinstall)`);
    } else if (r.reason === 'outside-root') {
      console.log(`   ⚠ refused to remove .orva/brain/ — symlink resolves outside project root`);
    }
  }

  // Handle .orva/ state directory
  if (plan.stateDir) {
    const orvaDir = path.join(cwd, '.orva');
    let shouldDeleteState = opts.deleteState;

    if (!opts.deleteState && !opts.keepState && !opts.yes) {
      console.log();
      console.log(`⚠️  The .orva/ state directory contains your project data:`);
      console.log(`   - config.yaml, state.json, JOURNEY.md`);
      console.log(`   - phases, decisions, progress, artifacts, context`);
      console.log(`   - ${plan.stateDir.files} files total`);
      console.log();
      console.log(`   If you keep it: /orva-init will report "already configured"`);
      console.log(`     and reuse your existing config + history on next install.`);
      console.log(`   If you delete it: next install starts fresh — no carry-over.`);
      console.log();
      shouldDeleteState = await askConfirm(
        `Also delete .orva/ state? This is destructive and cannot be undone. [y/N] `,
        { default: 'n' },
      );
    }

    if (shouldDeleteState) {
      const r = safeRmSync(orvaDir, path.resolve(cwd));
      if (r.ok) {
        console.log(`   ✓ removed .orva/ state directory`);
      } else if (r.reason === 'outside-root') {
        console.log(`   ⚠ refused to remove .orva/ — symlink resolves outside project root`);
      } else {
        console.log(`   ⚠ could not remove .orva/: ${r.reason}`);
      }
    } else {
      console.log(`   ℹ kept .orva/ state directory (your project data is preserved)`);
    }
  }

  // --purge: also wipe .planning/ artifacts (user project data beyond .orva/).
  // Without this, "uninstall + reinstall" carries forward stale phases /
  // sprints / SUMMARY files even after .orva/ is gone.
  if (opts.purge) {
    const planningDir = path.join(cwd, '.planning');
    if (fs.existsSync(planningDir)) {
      const r = safeRmSync(planningDir, path.resolve(cwd));
      if (r.ok) {
        console.log(`   ✓ removed .planning/ (--purge)`);
      } else if (r.reason === 'outside-root') {
        console.log(`   ⚠ refused to remove .planning/ — symlink resolves outside project root`);
      } else {
        console.log(`   ⚠ could not remove .planning/: ${r.reason}`);
      }
    }
  }

  console.log(`\n✅ Uninstall complete. Removed ${removed} files.`);
  if (backup.ok) {
    console.log(`   Backup: ${backup.path} (restore with: tar -xzf ${backup.path})`);
  }

  // Notice about what was intentionally preserved (#876 — never delete user data silently)
  const orvaStillExists = plan.stateDir && fs.existsSync(path.join(cwd, '.orva'));
  const planningStillExists = !opts.purge && fs.existsSync(path.join(cwd, '.planning'));
  const agentsRulesStillExists = !opts.purge && fs.existsSync(path.join(cwd, '.claude/agents/rules'));
  // Only flag .cursor/ as residue if orva files are still inside it — the dir
  // may exist for unrelated Cursor user config that was never touched by orva.
  const cursorStillExists = !opts.purge && (() => {
    const rulesDir = path.join(cwd, '.cursor/rules');
    if (!fs.existsSync(rulesDir)) return false;
    try {
      return fs.readdirSync(rulesDir).some(
        (f) => f.startsWith('orva-') || f === 'orva.mdc' || f === 'orva-method.mdc' || f === 'orva',
      );
    } catch { return false; }
  })();
  const gitignoreBlockStillExists = !opts.purge && (() => {
    try {
      const gi = path.join(cwd, '.gitignore');
      if (!fs.existsSync(gi)) return false;
      const txt = fs.readFileSync(gi, 'utf8');
      return txt.includes('# ===== orva-managed gitignore block') || txt.includes('# >>> orva >>>');
    } catch { return false; }
  })();
  // Only flag pre-commit as residue if the orva block is still present inside
  // it — the hook file may exist for user-written scripts unrelated to orva.
  const preCommitStillExists = !opts.purge && (() => {
    const hookPath = path.join(cwd, '.git/hooks/pre-commit');
    if (!fs.existsSync(hookPath)) return false;
    try {
      return fs.readFileSync(hookPath, 'utf8').includes('# ===== orva-managed pre-commit block =====');
    } catch { return false; }
  })();

  if (orvaStillExists || planningStillExists || agentsRulesStillExists || cursorStillExists || gitignoreBlockStillExists || preCommitStillExists) {
    console.log();
    console.log(`ℹ  Preserved (use --purge to remove all of these):`);
    if (orvaStillExists) {
      console.log(`      .orva/                    project state, config, decisions`);
    }
    if (planningStillExists) {
      console.log(`      .planning/                 ROADMAP, STATE, PROJECT scaffolds`);
    }
    if (agentsRulesStillExists) {
      console.log(`      .claude/agents/rules/      agent rule files`);
    }
    if (cursorStillExists) {
      console.log(`      .cursor/                   Cursor IDE integration`);
    }
    if (gitignoreBlockStillExists) {
      console.log(`      .gitignore                 orva-managed block still present`);
    }
    if (preCommitStillExists) {
      console.log(`      .git/hooks/                pre-commit hook still present`);
    }
    console.log();
    console.log(`   Full cleanup: orva uninstall --purge`);
  }

  // IDE cache reload hint — Claude Code caches the slash-command list in memory.
  // Without a window reload the removed commands remain visible.
  console.log();
  console.log(`💡 IDE reload required:`);
  console.log(`   VS Code / Cursor: Cmd+Shift+P → "Developer: Reload Window"`);
  console.log(`   If commands still appear after reload, check ~/.claude/commands/ for`);
  console.log(`   any globally-installed orva-* items (orva does not touch global installs).`);

  // Hint about reinstalling
  console.log(`\nTo reinstall later:`);
  console.log(`   orva install`);
}

// Re-exports for unit tests (W3.2 — issue #694 follow-up). The default
// export remains the async runner; these are attached afterwards so pure
// functions can be exercised without spawning a child process.
module.exports.isLocalOverride = isLocalOverride;
module.exports.planToPathList = planToPathList;
module.exports.discoverKnownActionSkills = discoverKnownActionSkills;
module.exports.stripOrvaGitignoreBlock = stripOrvaGitignoreBlock;
module.exports.removeSlashRouterHook = removeSlashRouterHook;

// Direct invocation — allow `node cli/uninstall.js [flags]` to run end-to-end.
// When called via cli/index.js, module.exports is invoked directly.
if (require.main === module) {
  module.exports(process.argv.slice(2))
    .catch((err) => {
      if (err instanceof PromptAbortError) {
        console.log('\n❌ Aborted.');
        process.exit(1);
      }
      console.error(`\n❌ Uninstall failed: ${err.message}`);
      if (process.env.DEBUG) console.error(err.stack);
      process.exit(1);
    });
}
