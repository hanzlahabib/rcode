import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { walk } from '../cli/lib/files.js';
import { read, ROOT } from './helpers.js';

const skills = fs.readdirSync(path.join(ROOT, 'rcode/skills'));
const agents = fs.readdirSync(path.join(ROOT, 'rcode/agents')).map((file) => file.replace(/\.md$/, ''));
const names = new Set([...skills, ...agents]);
const prompts = walk(ROOT, 'rcode');

// Name and description of every skill and agent are in context on every turn, in every project.
const MAX_FIXED_TOKENS = 700;

function frontmatter(rel) {
  const head = /^---\n([\s\S]*?)\n---\n/.exec(read(ROOT, rel))?.[1];
  assert.ok(head, `${rel} has no frontmatter`);
  const field = (key) => new RegExp(`^${key}: (.*)$`, 'm').exec(head)?.[1] ?? '';
  return { head, name: field('name'), description: JSON.parse(field('description')) };
}

const entries = [
  ...skills.map((name) => ({ name, rel: `rcode/skills/${name}/SKILL.md` })),
  ...agents.map((name) => ({ name, rel: `rcode/agents/${name}.md` })),
];

test('names match their files and are unique', () => {
  assert.equal(names.size, entries.length);
  for (const { name, rel } of entries) assert.equal(frontmatter(rel).name, name, rel);
});

test('fixed context cost stays small', () => {
  const text = entries.map(({ rel }) => frontmatter(rel)).map((f) => `- ${f.name}: ${f.description}`).join('\n');
  const tokens = Math.ceil(text.length / 4);
  assert.ok(tokens <= MAX_FIXED_TOKENS, `${tokens} tokens, limit ${MAX_FIXED_TOKENS}`);
});

test('every skill has the five required parts', () => {
  for (const name of skills) {
    const rel = `rcode/skills/${name}/SKILL.md`;
    const { head, description } = frontmatter(rel);
    const triggers = head.split('\n').filter((line) => line.startsWith('  - ')).length;
    assert.ok(triggers >= 5 && triggers <= 12, `${rel}: ${triggers} triggers`);
    assert.match(description, /Not for:/, rel);
    for (const heading of ['Overview', 'Workflow', 'Output Format', 'Examples']) {
      assert.match(read(ROOT, rel), new RegExp(`^## ${heading}$`, 'm'), `${rel}: ${heading}`);
    }
  }
});

test('every rcode-* name mentioned in a prompt or the README exists', () => {
  for (const rel of [...prompts, 'README.md']) {
    for (const [found] of read(ROOT, rel).matchAll(/\brcode-[a-z][a-z-]*/g)) {
      assert.ok(names.has(found), `${rel} mentions ${found}`);
    }
  }
});

test('every relative link in shipped and top-level docs resolves', () => {
  for (const rel of [...prompts, 'README.md', 'docs/migration-v5.md']) {
    for (const [, target] of read(ROOT, rel).matchAll(/\]\((?!https?:|#|mailto:)([^)#]+)/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, path.dirname(rel), target)), `${rel} links to ${target}`);
    }
  }
});

test('the package has no dependencies and every listed path exists', () => {
  const pkg = JSON.parse(read(ROOT, 'package.json'));
  for (const key of ['dependencies', 'optionalDependencies', 'devDependencies']) assert.equal(pkg[key], undefined);
  for (const rel of [...pkg.files, ...Object.values(pkg.bin)]) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
});
