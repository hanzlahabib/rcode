import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readIfFile, walk } from './files.js';

export const PACKAGE_ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const { name: PACKAGE_NAME, version: VERSION } = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
);

/** Records what was installed, so updates and uninstall touch only those files. */
export const MANIFEST = '.orva/install.json';

const IDE_DIRS = {
  claude: { skills: '.claude/skills', agents: '.claude/agents' },
  // `.agents/skills` is Codex's documented location; `.codex/skills` is its deprecated one. Codex custom agents are
  // TOML files, so the Markdown agents are not installed for it.
  codex: { skills: '.agents/skills' },
};
export const IDES = Object.keys(IDE_DIRS);

/** Everything the package installs for `ides`: Map of target path -> content. */
export function packageFiles(ides) {
  const files = new Map();
  for (const ide of ides) {
    for (const [kind, target] of Object.entries(IDE_DIRS[ide])) {
      const source = `orva/${kind}`;
      for (const rel of walk(PACKAGE_ROOT, source)) {
        files.set(target + rel.slice(source.length), fs.readFileSync(path.join(PACKAGE_ROOT, rel)));
      }
    }
  }
  return files;
}

/** Only these paths may be removed on the word of a manifest: a cloned repository can contain a forged one. */
const MANAGED_PATH = /^\.(claude|codex|agents)\/(skills|agents)\/orva-[\w-]+(\/[\w-]+)*\.md$/;

export function readManifest(base) {
  const raw = readIfFile(path.join(base, MANIFEST));
  if (!raw) return null;
  try {
    const { version, ides, files } = JSON.parse(raw);
    return { version, ides, files: Object.fromEntries(Object.entries(files).filter(([rel]) => MANAGED_PATH.test(rel))) };
  } catch (err) {
    throw new Error(`${path.join(base, MANIFEST)} is damaged. Delete it and run install again.`, { cause: err });
  }
}

/** `orva update` runs the new version from the home directory and names the project here. */
export const PROJECT_DIR_ENV = 'ORVA_PROJECT_DIR';

export function scopeBase({ project }) {
  return project ? (process.env[PROJECT_DIR_ENV] ?? process.cwd()) : os.homedir();
}

export function newBackupDir(base) {
  return path.join(base, '.orva/backup', new Date().toISOString().replace(/[:.]/g, '-'));
}
