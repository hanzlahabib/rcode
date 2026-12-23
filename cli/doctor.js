import os from 'node:os';
import path from 'node:path';
import { readIfFile, sha256 } from './lib/files.js';
import { PACKAGE_NAME, readManifest, VERSION } from './lib/layout.js';
import { planLegacyCleanup, uncleanableFiles } from './lib/legacy.js';

/** Claude Code hides a skill entirely when settings.json turns it off, which looks like a failed install. */
function disabledSkills(base, files) {
  const raw = readIfFile(path.join(base, '.claude/settings.json'));
  if (!raw) return [];
  let overrides;
  try {
    overrides = JSON.parse(raw).skillOverrides ?? {};
  } catch {
    return [];
  }
  const names = new Set(files.map((rel) => /^\.claude\/skills\/([^/]+)\//.exec(rel)?.[1]).filter(Boolean));
  return [...names].filter((name) => overrides[name] === 'off');
}

function inspect(label, base, { project, required }) {
  const manifest = readManifest(base);
  const files = Object.entries(manifest?.files ?? {});
  const legacy = planLegacyCleanup(base, new Set(files.map(([rel]) => rel)));
  const flag = project ? ' --project' : '';
  const problems = [];

  if (!manifest && required) problems.push(`not installed: run npx ${PACKAGE_NAME} install${flag}`);
  if (manifest && manifest.version !== VERSION) {
    problems.push(`installed version is ${manifest.version}, this CLI is ${VERSION}: run npx ${PACKAGE_NAME} install${flag}`);
  }
  const current = files.map(([rel, hash]) => ({ rel, hash, data: readIfFile(path.join(base, rel)) }));
  const missing = current.filter(({ data }) => !data);
  if (missing.length) problems.push(`${missing.length} files missing: run npx ${PACKAGE_NAME} install${flag}`);
  if (legacy.length) {
    const fix = manifest || required ? 'install' : 'uninstall';
    problems.push(`${legacy.length} leftovers from an older version: run npx ${PACKAGE_NAME} ${fix}${flag}`);
  }
  for (const rel of uncleanableFiles(base)) {
    problems.push(`${rel} still has content from an older version, but is not valid JSON or UTF-8: edit it by hand`);
  }
  for (const name of disabledSkills(base, files.map(([rel]) => rel))) {
    problems.push(`/${name} is turned off in .claude/settings.json (skillOverrides)`);
  }

  if (manifest || problems.length) {
    console.log(`${label}: ${manifest ? `v${manifest.version}, ${files.length} files, ${manifest.ides.join(' + ')}` : 'no install'}`);
  }
  for (const problem of problems) console.log(`  problem: ${problem}`);
  for (const { rel } of current.filter(({ hash, data }) => data && sha256(data) !== hash)) {
    console.log(`  edited: ${rel} (the next install moves your edit to a backup)`);
  }
  return problems.length;
}

/** Without --project, home is checked, plus whatever the current directory holds. */
function inspectBoth(home, cwd) {
  const projectInstalled = cwd !== home && readManifest(cwd) !== null;
  const problems = inspect('Home', home, { project: false, required: !projectInstalled });
  return cwd === home ? problems : problems + inspect('Project', cwd, { project: true, required: false });
}

export function doctor({ project }) {
  const cwd = process.cwd();
  const problems = project ? inspect('Project', cwd, { project: true, required: true }) : inspectBoth(os.homedir(), cwd);
  console.log(problems ? `${problems} problem(s) found.` : 'Everything is fine.');
  return problems ? 1 : 0;
}
