import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/** The content of a regular file, else null. Anything else, such as a device, could block or never end. */
export function readIfFile(file) {
  try {
    return fs.statSync(file).isFile() ? fs.readFileSync(file) : null;
  } catch (err) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(err.code)) return null;
    throw err;
  }
}

export function lstat(file) {
  try {
    return fs.lstatSync(file);
  } catch (err) {
    if (['ENOENT', 'ENOTDIR'].includes(err.code)) return undefined;
    throw err;
  }
}

/**
 * Whether `rel` really is inside `base` once symlinks are resolved. A cloned repository can contain links to anywhere,
 * so nothing is changed through one that leaves the project. The home directory's links are the user's own.
 */
export function staysInside(base, rel) {
  if (base === os.homedir()) return true;
  let existing = path.join(base, rel);
  while (!lstat(existing)) existing = path.dirname(existing);
  try {
    const inside = path.relative(fs.realpathSync(base), fs.realpathSync(existing));
    return inside !== '..' && !inside.startsWith(`..${path.sep}`) && !path.isAbsolute(inside);
  } catch (err) {
    if (['ENOENT', 'ELOOP'].includes(err.code)) return false; // dangling or circular link
    throw err;
  }
}

/** Replace a file in one step, so an interruption leaves the old content or the new, never half of it. */
function writeAtomic(file, data) {
  const target = lstat(file)?.isSymbolicLink() ? fs.realpathSync(file) : file;
  const mode = lstat(target)?.mode;
  const temp = `${target}.${randomUUID()}.orva-tmp`;
  try {
    // Created with the old mode, so a private file is never readable by others, even if this is interrupted.
    fs.writeFileSync(temp, data, { flag: 'wx', mode: mode === undefined ? 0o666 : mode & 0o777 });
    if (mode !== undefined) fs.chmodSync(temp, mode);
    fs.renameSync(temp, target);
  } catch (err) {
    fs.rmSync(temp, { force: true });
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
  const keepDepth = /^\.(orva|rcode|rihal)\//.test(rel) ? 1 : 2;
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
    // Already gone when two paths lead to one file, such as an AGENTS.md that links to CLAUDE.md.
    if ((kind !== 'write' || backup) && !fs.existsSync(file)) continue;
    if (kind === 'retire' || backup) {
      const saved = path.join(backupDir, rel);
      fs.mkdirSync(path.dirname(backupDir), { recursive: true });
      // Keeps a project's backup out of its next commit, so it comes before the first copy.
      // Not inside `backupDir`, which may hold a saved .gitignore.
      writeAtomic(path.join(path.dirname(backupDir), '.gitignore'), '*\n');
      // Private: the saved file may have been protected only by the directory it came from.
      fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
      fs.mkdirSync(path.dirname(saved), { recursive: true });
      fs.copyFileSync(file, saved);
    }
    if (kind === 'write') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, data);
    } else {
      fs.rmSync(file);
      pruneEmptyParents(base, rel);
    }
  }
}
