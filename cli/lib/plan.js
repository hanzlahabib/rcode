import fs from 'node:fs';
import path from 'node:path';
import { readIfFile, sha256 } from './files.js';
import { MANIFEST, packageFiles, readManifest, VERSION } from './layout.js';
import { planLegacyCleanup } from './legacy.js';

/** Writing through a symlinked skill or agent would change a file that lives somewhere else. */
function assertNoSymlink(base, rel) {
  const parts = rel.split('/');
  // Depth 3 is the skill directory or agent file itself; a symlinked `.claude` or `.claude/skills` is fine.
  for (let depth = 3; depth <= parts.length; depth += 1) {
    const file = path.join(base, ...parts.slice(0, depth));
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`${file} is a symlink. Remove or rename it, then run install again.`);
    }
  }
}

function planRemoveInstalled(base, installed, keep) {
  return Object.entries(installed).flatMap(([rel, hash]) => {
    const current = keep.has(rel) ? null : readIfFile(path.join(base, rel));
    return current ? [{ kind: sha256(current) === hash ? 'remove' : 'retire', rel }] : [];
  });
}

export function planInstall(base, ides) {
  const files = packageFiles(ides);
  const installed = readManifest(base)?.files ?? {};
  const changes = planLegacyCleanup(base, new Set([...files.keys(), ...Object.keys(installed)]));
  changes.push(...planRemoveInstalled(base, installed, files));

  const hashes = {};
  for (const [rel, data] of files) {
    assertNoSymlink(base, rel);
    hashes[rel] = sha256(data);
    const current = readIfFile(path.join(base, rel));
    if (current?.equals(data)) continue;
    changes.push({ kind: 'write', rel, data, backup: current !== null && sha256(current) !== installed[rel] });
  }
  // Last, so an interrupted install is finished by simply running it again.
  const manifest = `${JSON.stringify({ version: VERSION, ides, files: hashes }, null, 2)}\n`;
  if (readIfFile(path.join(base, MANIFEST))?.toString() !== manifest) {
    changes.push({ kind: 'write', rel: MANIFEST, data: manifest });
  }
  return changes;
}

export function planUninstall(base) {
  const manifest = readManifest(base);
  const installed = manifest?.files ?? {};
  const changes = planLegacyCleanup(base, new Set(Object.keys(installed)));
  changes.push(...planRemoveInstalled(base, installed, new Map()));
  if (manifest) changes.push({ kind: 'remove', rel: MANIFEST });
  return changes;
}
