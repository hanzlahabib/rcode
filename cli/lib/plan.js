import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lstat, readIfFile, sha256, staysInside } from './files.js';
import { MANIFEST, packageFiles, readManifest, VERSION } from './layout.js';
import { planLegacyCleanup } from './legacy.js';

/** A skill directory or agent file that is a symlink is the user's own link to something kept elsewhere. */
function linkInside(base, rel) {
  const parts = rel.split('/');
  // Depth 3 is the skill directory or agent file itself; a symlinked `.claude` or `.claude/skills` is fine.
  for (let depth = 3; depth <= parts.length; depth += 1) {
    const file = path.join(base, ...parts.slice(0, depth));
    if (lstat(file)?.isSymbolicLink()) return file;
  }
  return null;
}

/** Checked for every file before the first change, so a problem never leaves half an install. */
function assertWritable(base, rel) {
  const link = linkInside(base, rel);
  if (link) throw new Error(`${link} is a symlink. Remove or rename it, then run install again.`);
  const file = path.join(base, rel);
  if (!staysInside(base, rel)) throw new Error(`${file} is reached through a symlink that leaves ${base}. Remove the link first.`);
  if (lstat(file)?.isDirectory()) throw new Error(`${file} is a directory. Remove or rename it, then run install again.`);
  let parent = path.dirname(file);
  while (!lstat(parent)) parent = path.dirname(parent);
  if (!fs.statSync(parent).isDirectory()) throw new Error(`${parent} is a file. Remove or rename it, then run install again.`);
  fs.accessSync(parent, fs.constants.W_OK);
}

/** In a project, a link here can only be a repository trying to make us write somewhere else. */
function assertOwnDirIsReal(base) {
  if (base === os.homedir()) return;
  for (const rel of ['.orva', MANIFEST, '.orva/backup', '.orva/backup/.gitignore']) {
    const file = path.join(base, rel);
    if (lstat(file)?.isSymbolicLink()) throw new Error(`${file} is a symlink. Remove it, then try again.`);
  }
}

/** Backups are made while changes are applied, so their place is checked beforehand too. */
function assertCanBackUp(base, changes) {
  if (changes.some(({ kind, backup }) => kind === 'retire' || backup)) assertWritable(base, '.orva/backup/.gitignore');
}

function planRemoveInstalled(base, installed, keep) {
  const realPath = (file) => (fs.existsSync(file) ? fs.realpathSync(file) : file);
  // With one skills directory linked to another, an old path can be the same file as one being kept.
  const kept = new Set([...keep.keys()].map((rel) => realPath(path.join(base, rel))));
  return Object.entries(installed).flatMap(([rel, hash]) => {
    if (keep.has(rel) || linkInside(base, rel) || !staysInside(base, rel)) return [];
    if (kept.has(realPath(path.join(base, rel)))) return [];
    const current = readIfFile(path.join(base, rel));
    return current ? [{ kind: sha256(current) === hash ? 'remove' : 'retire', rel }] : [];
  });
}

export function planInstall(base, ides) {
  assertOwnDirIsReal(base);
  const files = packageFiles(ides);
  const installed = readManifest(base)?.files ?? {};
  const changes = planLegacyCleanup(base, new Set([...files.keys(), ...Object.keys(installed)]));
  changes.push(...planRemoveInstalled(base, installed, files));

  const hashes = {};
  for (const [rel, data] of files) {
    assertWritable(base, rel);
    hashes[rel] = sha256(data);
    const current = readIfFile(path.join(base, rel));
    if (current?.equals(data)) continue;
    changes.push({ kind: 'write', rel, data, backup: current !== null && sha256(current) !== installed[rel] });
  }
  // Last, so an interrupted install is finished by simply running it again.
  const manifest = `${JSON.stringify({ version: VERSION, ides, files: hashes }, null, 2)}\n`;
  if (readIfFile(path.join(base, MANIFEST))?.toString() !== manifest) {
    assertWritable(base, MANIFEST);
    changes.push({ kind: 'write', rel: MANIFEST, data: manifest });
  }
  assertCanBackUp(base, changes);
  return changes;
}

export function planUninstall(base) {
  assertOwnDirIsReal(base);
  const manifest = readManifest(base);
  const installed = manifest?.files ?? {};
  const changes = planLegacyCleanup(base, new Set(Object.keys(installed)));
  changes.push(...planRemoveInstalled(base, installed, new Map()));
  if (manifest) changes.push({ kind: 'remove', rel: MANIFEST });
  assertCanBackUp(base, changes);
  return changes;
}
