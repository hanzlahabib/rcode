/**
 * Finds what rcode v1-v4 (and its earlier `rihal` name) left behind.
 *
 * A file counts as ours only when its exact path is one an old release shipped (legacy-files.json, frozen
 * from git history). Anything else, including a user's own `rcode-*` skill, is left alone. Matches are
 * moved to a backup rather than deleted, because old releases kept no reliable record of user edits.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readIfFile, walk } from './files.js';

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
  ...['agent-manifest.csv', 'files-manifest.csv', 'manifest.yaml'].map((f) => `.rcode/_config/${f}`),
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

function stripRuleBlocks(text) {
  return text
    .replace(/\s*<!-- ===== (rcode|rihal)-managed rule block[\s\S]*?<!-- ===== end \1-managed rule block ===== -->\s*/g,
      (found, _name, offset, whole) => {
        if (offset === 0) return '';
        return offset + found.length === whole.length ? '\n' : '\n\n';
      })
    .replace(/(?:\n+---)?(?:^|\n+)## (?:rcode|rihal)[^\n]* Agents \(installed\)[\s\S]*?(?=\n#{1,2} |$)/gi,
      (_found, offset) => (offset === 0 ? '' : '\n'));
}

/** The old block also ignored paths that are not ours; keep those lines so nothing private becomes visible to git. */
function stripGitignoreBlock(text) {
  const block = /\n?# (?:===== (rcode|rihal)-managed gitignore block[\s\S]*?# ===== end \1-managed gitignore block =====|>>> (rcode|rihal) >>>[\s\S]*?# <<< \2 <<<)\n?/g;
  const outside = new Set(text.replace(block, '\n').split(/\r?\n/));
  const keep = (found) => ['.claude/', 'node_modules/', '.planning/']
    .filter((line) => !outside.has(line) && found.split(/\r?\n/).includes(line))
    .map((line) => `${line}\n`).join('');
  return text.replace(block, (found) => `\n${keep(found)}`);
}

function stripGitHookBlock(text) {
  if (text.includes('Installed by: rcode context --install-hook')) return '';
  const rest = text.replace(/\n?# ===== (rcode|rihal)-managed (pre-\w+) block =====[\s\S]*?# ===== end \1 \2 block =====\n?/g, '');
  return /^#!\S+\s*$/.test(rest) ? '' : rest;
}

function stripJsonHooks(text) {
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    return text; // not valid JSON: leave the user's file as it is
  }
  const ours = (hook) => /(rcode|rihal)-(hooks|slash-router)\.cjs/.test(hook?.command ?? '');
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

/** Changes that clear old releases out of `base`. `skip` holds paths the current version manages. */
export function planLegacyCleanup(base, skip = new Set()) {
  const files = [...GENERATED].filter((rel) => readIfFile(path.join(base, rel)))
    .concat(ROOTS.flatMap((root) => walk(base, root)));
  const changes = [...new Set(files)]
    .filter((rel) => !skip.has(rel) && (isLegacyFile(rel) || isUnprefixedCommand(base, rel)))
    .map((rel) => ({ kind: 'retire', rel }));

  for (const [rel, strip] of Object.entries(SHARED_FILES)) {
    const before = readIfFile(path.join(base, rel))?.toString('utf8');
    if (before === undefined) continue;
    const after = strip(before);
    if (after === before) continue;
    changes.push(after.trim() ? { kind: 'write', rel, data: after, backup: true } : { kind: 'retire', rel });
  }
  return changes;
}
