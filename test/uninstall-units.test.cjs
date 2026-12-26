/**
 * Unit tests for cli/uninstall.js pure helpers (Wave 3 W3.2 — issue #694
 * follow-up). Closes the test-coverage gap called out by lens audit Lens 15.
 *
 * Pure functions only — no fs / spawn / process state. The destructive
 * --purge round-trip lives in test/uninstall-purge.test.cjs (integration).
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const uninstall = require('../cli/uninstall.js');
const { makeTempDir, cleanup } = require('./helpers.cjs');

// ---- isLocalOverride ----

test('isLocalOverride matches *.local.<ext> for known extensions', () => {
  for (const name of [
    'foo.local.md',
    'foo.local.mdc',
    'config.local.json',
    'agents.local.yaml',
    'agents.local.yml',
    'data.local.toml',
    'helper.local.js',
    'helper.local.ts',
  ]) {
    assert.strictEqual(uninstall.isLocalOverride(name), true, `expected ${name} to match`);
  }
});

test('isLocalOverride does NOT match plain orva files', () => {
  for (const name of [
    'orva-waleed.md',
    'foo.md',
    'foo.local.txt',          // unsupported extension
    'foo.localmd',             // missing dot
    'localfoo.md',             // missing .local.
    'foo.LOCAL.md',            // case-sensitive by design
  ]) {
    assert.strictEqual(uninstall.isLocalOverride(name), false, `expected ${name} NOT to match`);
  }
});

// ---- stripOrvaGitignoreBlock — issue #684 ----

test('stripOrvaGitignoreBlock removes the current sentinel block', () => {
  const before = `node_modules/
*.tmp

# ===== orva-managed gitignore block =====
.orva/state.json
.planning/_backup/
# ===== end orva-managed gitignore block =====

other-stuff
`;
  const after = uninstall.stripOrvaGitignoreBlock(before);
  assert.doesNotMatch(after, /orva-managed/);
  assert.match(after, /node_modules\//);
  assert.match(after, /\*\.tmp/);
  assert.match(after, /other-stuff/);
});

test('stripOrvaGitignoreBlock removes legacy >>>/<<< fenced shape', () => {
  const before = `keep-me

# >>> orva >>>
.orva/
# <<< orva <<<

keep-me-too
`;
  const after = uninstall.stripOrvaGitignoreBlock(before);
  assert.doesNotMatch(after, />>> orva >>>/);
  assert.doesNotMatch(after, /<<< orva <<</);
  assert.match(after, /keep-me/);
  assert.match(after, /keep-me-too/);
});

test('stripOrvaGitignoreBlock preserves user comments starting with "# orva"', () => {
  // The very bug #684 fixed — make sure we don't regress.
  const before = `node_modules/

# ===== orva-managed gitignore block =====
.orva/state.json
# ===== end orva-managed gitignore block =====

# orva is great — this is MY note
my-secret.txt
# orva-related thoughts
keep-me.txt
`;
  const after = uninstall.stripOrvaGitignoreBlock(before);
  // orva block is gone
  assert.doesNotMatch(after, /orva-managed/);
  // User content is preserved
  assert.match(after, /# orva is great/);
  assert.match(after, /my-secret\.txt/);
  assert.match(after, /# orva-related thoughts/);
  assert.match(after, /keep-me\.txt/);
});

test('stripOrvaGitignoreBlock is a no-op when no orva block is present', () => {
  const before = '# orva is mentioned here but no block exists\nfoo.txt\n';
  const after = uninstall.stripOrvaGitignoreBlock(before);
  assert.strictEqual(after, before);
});

test('stripOrvaGitignoreBlock collapses 3+ blank lines down to 2', () => {
  const before = 'a\n\n\n\n\nb\n';
  const after = uninstall.stripOrvaGitignoreBlock(before);
  assert.strictEqual(after, 'a\n\nb\n');
});

// ---- planToPathList — issue #683 ----

function emptyPlan() {
  return {
    claude:   { skills: [], commands: [], agents: [] },
    cursor:   [],
    windsurf: [],
    antigravity: [],
    agentsMd: false,
  };
}

test('planToPathList without --purge: claude flat layout pushes individual orva-*.md paths (#704)', () => {
  const dir = makeTempDir();
  const plan = emptyPlan();
  plan.claude.skills = ['orva-do', 'orva-noor'];
  // Flat (claude) layout: command names start with orva-
  plan.claude.commands = ['orva-status.md'];
  plan.claude.agents = ['orva-waleed.md'];

  const paths = uninstall.planToPathList(plan, dir, { purge: false });

  assert.ok(paths.includes(path.join('.claude/skills', 'orva-do')));
  assert.ok(paths.includes(path.join('.claude/skills', 'orva-noor')));
  // Each flat file pushed individually; legacy subdir NOT added.
  assert.ok(paths.includes(path.join('.claude/commands', 'orva-status.md')));
  assert.ok(!paths.includes('.claude/commands/orva'));
  assert.ok(paths.includes(path.join('.claude/agents', 'orva-waleed.md')));
  // No purge → no state dirs
  assert.ok(!paths.some(p => p.startsWith('.orva')));
  assert.ok(!paths.includes('.planning'));

  cleanup(dir);
});

test('planToPathList without --purge: vscode subdir layout pushes parent dir once (#704)', () => {
  const dir = makeTempDir();
  const plan = emptyPlan();
  // Subdir (vscode) layout: command names lack orva- prefix
  plan.claude.commands = ['status.md', 'do.md'];

  const paths = uninstall.planToPathList(plan, dir, { purge: false });

  // Subdir pushed once; no individual files.
  assert.ok(paths.includes('.claude/commands/orva'));
  assert.ok(!paths.includes(path.join('.claude/commands', 'status.md')));

  cleanup(dir);
});

test('planToPathList with --purge includes .orva/<children> AND .planning/', (t) => {
  const dir = makeTempDir();
  t.after(() => cleanup(dir));

  // Seed a fake .orva/ with three subdirs and one file. Backups dir must
  // be excluded so the tarball doesn't try to read itself.
  fs.mkdirSync(path.join(dir, '.orva', 'context'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.orva', 'backups'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.orva', 'state.json'), '{}');
  fs.writeFileSync(path.join(dir, '.orva', 'config.yaml'), '');
  fs.mkdirSync(path.join(dir, '.planning'), { recursive: true });

  const paths = uninstall.planToPathList(emptyPlan(), dir, { purge: true });

  // Each .orva/ entry except backups/ shows up.
  assert.ok(paths.includes(path.join('.orva', 'context')), '.orva/context missing');
  assert.ok(paths.includes(path.join('.orva', 'state.json')), '.orva/state.json missing');
  assert.ok(paths.includes(path.join('.orva', 'config.yaml')), '.orva/config.yaml missing');
  assert.ok(!paths.includes(path.join('.orva', 'backups')), 'backups dir should be excluded');
  // .planning/ included as a single dir.
  assert.ok(paths.includes('.planning'), '.planning missing');
});

test('planToPathList includes AGENTS.md only when plan.agentsMd is true and the file exists', (t) => {
  const dir = makeTempDir();
  t.after(() => cleanup(dir));

  // Case 1: plan says yes but file missing → not included.
  let plan = emptyPlan();
  plan.agentsMd = true;
  let paths = uninstall.planToPathList(plan, dir, { purge: false });
  assert.ok(!paths.includes('AGENTS.md'));

  // Case 2: plan says yes and file exists → included.
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# AGENTS\n');
  paths = uninstall.planToPathList(plan, dir, { purge: false });
  assert.ok(paths.includes('AGENTS.md'));
});

// ---- discoverKnownActionSkills ----

test('discoverKnownActionSkills returns the actions from the package manifest', () => {
  const skills = uninstall.discoverKnownActionSkills();
  // Must be an array and include a known stable skill name.
  assert.ok(Array.isArray(skills));
  assert.ok(skills.length > 0, 'expected at least one action skill discovered');
  // Names should all start with orva- after the manifest normalisation
  // (cli/lib/manifest.cjs:50 prefixes the bareId).
  for (const s of skills) {
    assert.ok(s.startsWith('orva-'), `expected orva- prefix on ${s}`);
  }
});
