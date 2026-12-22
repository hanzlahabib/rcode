import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { walk } from '../cli/lib/files.js';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** A throwaway home and project directory, removed when the test ends. */
export function sandbox(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rcode-test-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home');
  const project = path.join(dir, 'project');
  fs.mkdirSync(home);
  fs.mkdirSync(project);
  const rcode = (...args) => {
    const result = spawnSync(process.execPath, [path.join(ROOT, 'cli/index.js'), ...args], {
      cwd: project,
      env: { ...process.env, HOME: home, USERPROFILE: home },
      encoding: 'utf8',
    });
    return { code: result.status, out: result.stdout + result.stderr };
  };
  return { home, project, rcode };
}

export function write(base, rel, content) {
  const file = path.join(base, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

export const read = (base, rel) => fs.readFileSync(path.join(base, rel), 'utf8');
export const exists = (base, rel) => fs.existsSync(path.join(base, rel));

/** All files under `base`, without the backups rcode makes. */
export function files(base) {
  return fs.readdirSync(base, { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? walk(base, entry.name) : [entry.name]))
    .filter((rel) => !rel.startsWith('.rcode/backup/'))
    .sort();
}

/** The backed-up copy of `rel`, or null. */
export function backupOf(base, rel) {
  const root = path.join(base, '.rcode/backup');
  if (!fs.existsSync(root)) return null;
  const run = fs.readdirSync(root).find((name) => name !== '.gitignore' && exists(root, `${name}/${rel}`));
  return run ? read(root, `${run}/${rel}`) : null;
}
