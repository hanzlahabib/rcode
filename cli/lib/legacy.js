/**
 * Finds what rcode v1-v4 (and its earlier `rihal` name) left behind.
 *
 * A file counts as ours only when its exact path is one an old release shipped (legacy-files.json, frozen
 * from git history). Anything else, including a user's own `rcode-*` skill, is left alone. Matches are
 * moved to a backup rather than deleted, because old releases kept no reliable record of user edits.
 */
import fs from 'node:fs';
import path from 'node:path';
import { lstat, readIfFile, staysInside, walk } from './files.js';

const shipped = JSON.parse(fs.readFileSync(new URL('./legacy-files.json', import.meta.url), 'utf8'));
const commands = new Set(shipped.commands);
const agents = new Set(shipped.agents);
const agentRules = new Set(shipped.agentRules);
const runtime = new Set(shipped.runtime);
const skills = new Map(Object.entries(shipped.skills).map(([name, files]) => [name, new Set(files)]));

const ROOTS = [
  '.claude/commands', '.claude/agents', '.claude/skills', '.codex/skills', '.cursor/rules', '.windsurf/rules',
  '.gemini/rcode', '.gemini/rihal', '.antigravity', '.rcode', '.rihal',
];
const GENERATED = new Set([
  '.claude/.rcode-install-receipt', '.claude/.rihal-install-receipt', '.rcode/.welcome-shown',
  '.rcode/state.json.lock', '.rcode/bin/rcode-slash-router.cjs',
  ...['agent-manifest.csv', 'files-manifest.csv', 'manifest.yaml']
    .flatMap((f) => [`.rcode/_config/${f}`, `.rihal/_config/${f}`]),
]);

const isAgentFile = (rest) =>
  rest.startsWith('rules/') ? agentRules.has(rest.slice('rules/'.length)) : agents.has(stem(rest));
const isSkillFile = (name, rest) => (commands.has(name) && rest === 'SKILL.md')
  || (skills.has(name) && (skills.get(name).has(rest) || rest.includes('__pycache__/')));
const stem = (file) => file.replace(/^(rcode|rihal)-/, '').replace(/\.md$/, '');

/** Path pattern -> whether the rest of the path is one an old release wrote there. */
const RULES = [
  [/^\.claude\/commands\/(?:rcode|rihal)[-/]([^/]+)\.md$/, (name) => commands.has(stem(name))],
  [/^\.claude\/agents\/(rules\/.+|(?:rcode|rihal)-[^/]+\.md)$/, isAgentFile],
  [/^\.(?:claude|codex)\/skills\/(?:rcode|rihal)-([^/]+)\/(.+)$/, isSkillFile],
  [/^\.(?:cursor|windsurf)\/rules\/(?:rcode|rihal)-([^/]+)\.mdc$/, (name) => name === 'prefer-do' || name === 'method' || agents.has(name)],
  [/^(?:\.(?:cursor|windsurf)\/rules|\.gemini|\.antigravity)\/(?:rcode|rihal)\/agents\/(.+)$/, (rest) => isAgentFile(rest.replace(/\.mdc$/, '.md'))],
  [/^(?:\.(?:cursor|windsurf)\/rules|\.gemini|\.antigravity)\/(?:rcode|rihal)\/commands\/([^/]+)\.mdc?$/, (name) => commands.has(stem(name))],
  [/^\.antigravity\/agents\/((?:rcode|rihal)-[^/]+\.md)$/, isAgentFile],
  [/^\.(?:rcode|rihal)\/slash-commands\/([^/]+\.md)$/, (file) => commands.has(stem(file))],
  [/^\.(?:rcode|rihal)\/agents\/([^/]+\.md)$/, isAgentFile],
  [/^\.(?:rcode|rihal)\/agents-rules\/(.+)$/, (rest) => agentRules.has(rest)],
  [/^\.(?:rcode|rihal)\/skills\/(?:agents\/)?(?:(?:rcode|rihal)-)?([^/]+)\/(.+)$/, isSkillFile],
  [/^\.(?:rcode|rihal)\/(.+)$/, (rest) => runtime.has(rest)],
];

function isLegacyFile(rel) {
  return GENERATED.has(rel) || RULES.some(([pattern, matches]) => {
    const found = pattern.exec(rel);
    return found !== null && matches(...found.slice(1));
  });
}

/** v4 also wrote commands without a prefix. A user can own a `plan.md` too, so the frontmatter has to name rcode. */
function isUnprefixedCommand(base, rel) {
  const name = /^\.claude\/commands\/([^/]+)\.md$/.exec(rel)?.[1];
  return commands.has(name) && /^---\r?\nname: "?(rcode|rihal)[-:]/.test(readIfFile(path.join(base, rel)));
}

// A block never spans a second start marker, so text that only mentions the marker is not taken for one.
const RULE_BLOCK = /\n*^<!-- ===== (rcode|rihal)-managed rule block(?:(?!^<!-- ===== \1-managed rule block)[\s\S])*?^<!-- ===== end \1-managed rule block ===== -->[ \t\r]*(?:\n+|$(?![\s\S]))/gm;
// Every release ended the section with the same "State directory" line. Text after it is the user's.
const AGENTS_SECTION = /(?:\n+---)?(?:^|\n+)## (?:rcode|rihal)(?: code| method)? Agents \(installed\)(?:(?!\n#)[\s\S])*?\nState directory: [^\n]*\n?/gi;

function stripRuleBlocks(text) {
  return text
    .replace(RULE_BLOCK, (found, _name, offset, whole) => {
      if (offset === 0) return '';
      return offset + found.length === whole.length ? '\n' : '\n\n';
    })
    .replace(AGENTS_SECTION, (_found, offset) => (offset === 0 ? '' : '\n'));
}

/** Drop the block but keep each pattern for files that stay, so nothing private becomes visible to git. */
function stripGitignoreBlock(text) {
  const block = /\n?# (?:===== (rcode|rihal)-managed gitignore block[\s\S]*?# ===== end \1-managed gitignore block =====|>>> (rcode|rihal) >>>[\s\S]*?# <<< \2 <<<)\n?/g;
  const installed = /^\.(rcode|rihal)\/((bin|data|workflows|references|commands|skills)\/|state\.json\.lock)$/;
  const outside = new Set(text.replace(block, '\n').split('\n'));
  const keep = (found) => found.split('\n')
    .filter((line) => line.trim() && !line.startsWith('#') && !installed.test(line) && !outside.has(line))
    .map((line) => `${line}\n`).join('');
  return text.replace(block, (found) => `\n${keep(found)}`);
}

function stripGitHookBlock(text) {
  const rest = text
    .replace(/(?:(?<=\n)\n)?^# ===== (rcode|rihal)-managed (pre-\w+) block =====[\s\S]*?^# ===== end \1 \2 block =====[ \t]*(?:\n|$(?![\s\S]))/gm, '')
    .replace(/(?:^# .*memory bank freshness.*\n)?^# Installed by: (?:rcode|rihal(?:-code)?) context --install-hook\n[\s\S]*?^fi(?:\n|$(?![\s\S]))/gm, '');
  return rest !== text && /^#!.*\s*$/.test(rest) ? '' : rest;
}

const OLD_HOOK = /(rcode|rihal)-(hooks|slash-router)\.cjs/;

function stripJsonHooks(text) {
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    return text; // not valid JSON: leave the user's file as it is
  }
  const ours = (hook) => OLD_HOOK.test(hook?.command ?? '');
  let removed = false;
  for (const [event, groups] of Object.entries(config?.hooks ?? {})) {
    if (!Array.isArray(groups)) continue;
    const kept = groups.flatMap((group) => {
      if (!Array.isArray(group?.hooks) || !group.hooks.some(ours)) return [group];
      removed = true;
      const hooks = group.hooks.filter((hook) => !ours(hook));
      return hooks.length ? [{ ...group, hooks }] : [];
    });
    if (kept.length) config.hooks[event] = kept;
    else if (groups.length) delete config.hooks[event];
  }
  if (!removed) return text;
  if (Object.keys(config.hooks).length === 0) delete config.hooks;
  return Object.keys(config).length ? `${JSON.stringify(config, null, 2)}\n` : '';
}

/** Files the user owns that old releases added a marked section to. */
const SHARED_FILES = {
  'CLAUDE.md': stripRuleBlocks,
  'AGENTS.md': stripRuleBlocks,
  '.gitignore': stripGitignoreBlock,
  '.git/hooks/pre-commit': stripGitHookBlock,
  '.git/hooks/pre-push': stripGitHookBlock,
  '.git/hooks/post-commit': stripGitHookBlock,
  '.claude/settings.json': stripJsonHooks,
  '.claude/settings.local.json': stripJsonHooks,
  '.codex/hooks.json': stripJsonHooks,
  '.gemini/antigravity/settings.json': stripJsonHooks,
};

/** The file as text, or null if it is not UTF-8: rewriting it would damage the user's characters. */
function readText(file) {
  const raw = readIfFile(file);
  const text = raw?.toString('utf8');
  return raw && Buffer.from(text).equals(raw) ? text : null;
}

/** Runs `strip` on LF text without a byte order mark, then puts both back. */
function stripKeepingFormat(strip, text) {
  if (text.startsWith('\uFEFF')) {
    const after = stripKeepingFormat(strip, text.slice(1));
    return after.trim() ? `\uFEFF${after}` : after;
  }
  if (!text.includes('\r\n') || /(^|[^\r])\n/.test(text)) return strip(text);
  const lf = text.replaceAll('\r\n', '\n');
  const after = strip(lf);
  return after === lf ? text : after.replaceAll('\n', '\r\n');
}

/** Shared files that still have old content which cannot be removed safely. */
export function uncleanableFiles(base) {
  return Object.entries(SHARED_FILES).filter(([rel, strip]) => {
    if (!staysInside(base, rel)) return false;
    const raw = readIfFile(path.join(base, rel))?.toString('latin1').replace(/^\u00EF\u00BB\u00BF/, '');
    if (!raw || !(OLD_HOOK.test(raw) || /===== (rcode|rihal)-managed/.test(raw))) return false;
    if (readText(path.join(base, rel)) === null) return true;
    if (strip !== stripJsonHooks) return false;
    try {
      JSON.parse(raw);
      return false;
    } catch {
      return true;
    }
  }).map(([rel]) => rel);
}

/** Changes that clear old releases out of `base`. `skip` holds paths the current version manages. */
export function planLegacyCleanup(base, skip = new Set()) {
  const files = [...GENERATED].filter((rel) => staysInside(base, rel) && readIfFile(path.join(base, rel)))
    .concat(ROOTS.filter((root) => staysInside(base, root)).flatMap((root) => walk(base, root)));
  const changes = [...new Set(files)]
    .filter((rel) => !skip.has(rel) && (isLegacyFile(rel) || isUnprefixedCommand(base, rel)))
    .map((rel) => ({ kind: 'retire', rel }));

  for (const [rel, strip] of Object.entries(SHARED_FILES)) {
    const file = path.join(base, rel);
    const before = staysInside(base, rel) ? readText(file) : null;
    if (before === null) continue;
    const after = stripKeepingFormat(strip, before);
    if (after === before) continue;
    // A link is kept and its target emptied; removing the link would leave the old content behind it.
    const removable = !after.trim() && !lstat(file).isSymbolicLink();
    changes.push(removable ? { kind: 'retire', rel } : { kind: 'write', rel, data: after, backup: true });
  }
  return changes;
}
