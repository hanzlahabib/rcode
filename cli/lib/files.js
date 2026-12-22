import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function readIfFile(file) {
  try {
    return fs.readFileSync(file);
  } catch (err) {
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(err.code)) return null;
    throw err;
  }
}

/** Regular files under `dir`, as '/'-separated paths relative to `base`. Symlinks are never followed. */
export function walk(base, dir) {
  let entries;
  try {
    entries = fs.readdirSync(path.join(base, dir), { withFileTypes: true });
  } catch (err) {
    if (['ENOENT', 'ENOTDIR'].includes(err.code)) return [];
    throw err;
  }
  return entries.flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return walk(base, rel);
    return entry.isFile() ? [rel] : [];
  });
}

/** Remove the directories left empty above `rel`, but never a top-level one such as `.claude`. */
function pruneEmptyParents(base, rel) {
  if (rel.startsWith('.git/')) return;
  const keepDepth = /^\.(nzm|rcode|rihal)\//.test(rel) ? 1 : 2;
  let dir = path.posix.dirname(rel);
  while (dir !== '.' && dir.split('/').length >= keepDepth) {
    try {
      fs.rmdirSync(path.join(base, dir));
    } catch {
      return; // not empty, or already gone
    }
    dir = path.posix.dirname(dir);
  }
}

/**
 * Apply planned changes under `base`. Change kinds:
 *   remove  delete a file this tool wrote and nobody edited
 *   retire  move a file to `backupDir`, because it is old or was edited
 *   write   write `data`; with `backup: true` the current content is copied to `backupDir` first
 */
export function applyChanges(base, changes, backupDir) {
  for (const { kind, rel, data, backup } of changes) {
    const file = path.join(base, rel);
    if (kind === 'retire' || backup) {
      const saved = path.join(backupDir, rel);
      fs.mkdirSync(path.dirname(saved), { recursive: true });
      fs.copyFileSync(file, saved);
      // Keeps a project's backup out of its next commit. `backupDir` itself may hold a saved .gitignore.
      fs.writeFileSync(path.join(path.dirname(backupDir), '.gitignore'), '*\n');
    }
    if (kind === 'write') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data);
    } else {
      fs.rmSync(file);
      pruneEmptyParents(base, rel);
    }
  }
}
