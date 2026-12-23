import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { packageFiles } from '../cli/lib/layout.js';
import { backupOf, exists, files, read, sandbox, write } from './helpers.js';

const shipped = JSON.parse(fs.readFileSync(new URL('../cli/lib/legacy-files.json', import.meta.url), 'utf8'));

/** Every place v3 and v4 put their files, for every editor they supported. */
function legacyFiles() {
  const out = ['.claude/.rcode-install-receipt', '.rcode/.welcome-shown', '.rcode/_config/files-manifest.csv',
    '.rihal/_config/agent-manifest.csv', '.rihal/_config/files-manifest.csv', '.rihal/_config/manifest.yaml',
    '.rcode/bin/rcode-slash-router.cjs', '.cursor/rules/rcode-prefer-do.mdc', '.windsurf/rules/rcode-prefer-do.mdc'];
  for (const brand of ['rcode', 'rihal']) {
    for (const name of shipped.commands) {
      out.push(`.claude/commands/${brand}-${name}.md`, `.claude/commands/${brand}/${name}.md`,
        `.claude/skills/${brand}-${name}/SKILL.md`, `.cursor/rules/${brand}/commands/${name}.mdc`,
        `.gemini/${brand}/commands/${name}.md`, `.antigravity/${brand}/commands/${name}.md`,
        `.${brand}/slash-commands/${name}.md`);
    }
    for (const name of shipped.agents) {
      out.push(`.claude/agents/${brand}-${name}.md`, `.windsurf/rules/${brand}/agents/${brand}-${name}.mdc`,
        `.antigravity/agents/${brand}-${name}.md`);
    }
    for (const rel of shipped.agentRules) {
      out.push(`.claude/agents/rules/${rel}`, `.${brand}/agents-rules/${rel}`, `.cursor/rules/${brand}/agents/rules/${rel}`);
    }
    for (const rel of shipped.runtime) out.push(`.${brand}/${rel}`);
    for (const [name, rels] of Object.entries(shipped.skills)) {
      for (const rel of rels) {
        out.push(`.claude/skills/${brand}-${name}/${rel}`, `.codex/skills/${brand}-${name}/${rel}`,
          `.${brand}/skills/${brand}-${name}/${rel}`);
      }
    }
  }
  return [...new Set(out)];
}

const USER_FILES = {
  '.claude/skills/rcode-mine/SKILL.md': 'own skill with our prefix',
  '.claude/skills/rcode-do/notes.md': 'own file inside an old skill',
  '.claude/skills/brainstorm/SKILL.md': 'own skill with an old bare name',
  '.claude/commands/rcode-custom.md': 'own command with our prefix',
  '.claude/commands/plan.md': '---\nname: plan\n---\nown command with an old name',
  '.claude/agents/rcode-fatima.local.md': 'local override',
  '.claude/agents/rules/mine.md': 'own agent rule',
  '.claude/agents/helper.md': 'own agent',
  '.codex/skills/mine/SKILL.md': 'own codex skill',
  '.cursor/rules/mine.mdc': 'own cursor rule',
  '.rcode/state.json': '{}',
  '.rcode/config.yaml': 'mode: yolo\n',
  '.rcode/memory/decisions.md': 'project notes',
  '.rcode/workflows/mine.md': 'own workflow',
  '.planning/ROADMAP.md': 'roadmap',
};

function seed(base) {
  for (const rel of legacyFiles()) write(base, rel, 'old');
  write(base, '.claude/commands/council.md', '---\nname: rcode-council\n---\nold');
  for (const [rel, content] of Object.entries(USER_FILES)) write(base, rel, content);
}

const userPaths = Object.keys(USER_FILES).sort();

test('install over v3/v4 replaces every old file and keeps every user file', (t) => {
  const { home, orva } = sandbox(t);
  seed(home);
  assert.equal(orva('install').code, 0);
  const current = [...packageFiles(['claude']).keys(), '.orva/install.json'];
  assert.deepEqual(files(home), [...userPaths, ...current].sort());
  for (const [rel, content] of Object.entries(USER_FILES)) assert.equal(read(home, rel), content, rel);
  assert.equal(backupOf(home, '.claude/commands/rcode-council.md'), 'old');
  assert.equal(orva('doctor').code, 0);
});

test('uninstall removes v3/v4 without installing v5 first', (t) => {
  const { project, orva } = sandbox(t);
  seed(project);
  assert.match(orva('doctor').out, /leftovers from an older version: run npx orva uninstall --project/);
  assert.equal(orva('uninstall', '--project').code, 0);
  assert.deepEqual(files(project), userPaths);
});

const ruleBlock = '<!-- ===== rcode-managed rule block (npx orva install) ===== -->\n\n## rcode\n\ntext\n\n<!-- ===== end rcode-managed rule block ===== -->\n';
const ourHook = { type: 'command', command: 'sh -c \'exec node ".rcode/bin/rcode-hooks.cjs" stop\'' };
const userHook = { type: 'command', command: 'mine.sh' };

test('sections old versions added to shared files are removed, the rest is kept', (t) => {
  const { project, orva } = sandbox(t);
  write(project, 'CLAUDE.md', `# Mine\n\nbefore\n\n${ruleBlock}\nafter\n`);
  write(project, 'AGENTS.md', '# Team\n\n---\n\n## rcode Agents (installed)\n\n- x\n\nState directory: `.rihal/`\n\n## Ours\n\nkeep\n');
  write(project, '.gitignore',
    'dist/\n\n# ===== rcode-managed gitignore block (npx orva install) =====\n.claude/\n.rcode/bin/\nnode_modules/\n.planning/\n# ===== end rcode-managed gitignore block =====\n*.log\n');
  write(project, '.git/hooks/pre-commit',
    '#!/bin/sh\nnpm test\n\n# ===== rcode-managed pre-commit block =====\nx\n# ===== end rcode pre-commit block =====\n');
  write(project, '.git/hooks/pre-push',
    '#!/bin/sh\n\n# ===== rcode-managed pre-push block =====\nx\n# ===== end rcode pre-push block =====\n');
  write(project, '.claude/settings.json', JSON.stringify({
    permissions: { allow: ['Bash(ls)'] },
    hooks: { Stop: [{ matcher: '', hooks: [ourHook] }], PreToolUse: [{ matcher: 'Bash', hooks: [userHook, ourHook] }] },
  }));
  assert.equal(orva('uninstall', '--project').code, 0);

  assert.equal(read(project, 'CLAUDE.md'), '# Mine\n\nbefore\n\nafter\n');
  assert.equal(read(project, 'AGENTS.md'), '# Team\n\n## Ours\n\nkeep\n');
  // Lines that hide things other than rcode's own files stay, so nothing private turns up in git.
  assert.equal(read(project, '.gitignore'), 'dist/\n\n.claude/\nnode_modules/\n.planning/\n*.log\n');
  assert.equal(read(project, '.git/hooks/pre-commit'), '#!/bin/sh\nnpm test\n');
  assert.equal(exists(project, '.git/hooks/pre-push'), false);
  assert.deepEqual(JSON.parse(read(project, '.claude/settings.json')), {
    permissions: { allow: ['Bash(ls)'] },
    hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [userHook] }] },
  });
  assert.match(backupOf(project, 'CLAUDE.md'), /rcode-managed/);
  assert.equal(read(project, '.orva/backup/.gitignore'), '*\n');
});

test('shared files without rcode content, or that cannot be parsed, are untouched', (t) => {
  const { home, orva } = sandbox(t);
  const same = {
    'CLAUDE.md': '# rcode notes\n\n## rcode\n\nmine\n',
    '.gitignore': '# rcode\n.rcode/\n',
    '.claude/settings.json': '{ "hooks": {"Stop": []},   "x": 1 }',
    '.codex/hooks.json': '{ not json rcode-slash-router.cjs',
  };
  for (const [rel, content] of Object.entries(same)) write(home, rel, content);
  orva('install');
  orva('uninstall');
  for (const [rel, content] of Object.entries(same)) assert.equal(read(home, rel), content, rel);
});

test('a file that held only rcode content is removed', (t) => {
  const { home, orva } = sandbox(t);
  write(home, '.codex/hooks.json', JSON.stringify({
    hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node "/h/.rcode/bin/rcode-slash-router.cjs"' }] }] },
  }));
  write(home, 'CLAUDE.md', ruleBlock);
  orva('uninstall');
  assert.deepEqual(files(home), []);
});

test('the git hook of version 2.1, signed rihal-code, is removed', (t) => {
  const { project, orva } = sandbox(t);
  write(project, '.git/hooks/post-commit',
    '#!/bin/sh\n# Installed by: rihal-code context --install-hook\nif x; then\n  y\nfi\n./deploy.sh\n');
  assert.equal(orva('uninstall', '--project').code, 0);
  assert.equal(read(project, '.git/hooks/post-commit'), '#!/bin/sh\n./deploy.sh\n');
});
