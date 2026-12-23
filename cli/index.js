#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { parseArgs } from 'node:util';
import { doctor } from './doctor.js';
import { applyChanges } from './lib/files.js';
import { IDES, newBackupDir, PACKAGE_NAME, PROJECT_DIR_ENV, readManifest, scopeBase, VERSION } from './lib/layout.js';
import { planInstall, planUninstall } from './lib/plan.js';

const HELP = `nzm ${VERSION}

Usage: nzm <command> [options]
       npx ${PACKAGE_NAME} <command> [options]   (without a global install)

  install     Install the skills and agents, replacing any older version
  update      Fetch the latest release and install it
  uninstall   Remove everything nizamify installed, including older versions
  doctor      Check the installation

Options:
  --project      Use the current directory instead of your home directory
  --ide <list>   install and update: ${IDES.join(', ')} (comma separated; default: what is installed, else claude)
  --dry-run      Show what would change without changing it
`;

function run(changes, base, { 'dry-run': dryRun }) {
  const backupDir = newBackupDir(base);
  if (dryRun) {
    for (const { kind, rel, backup } of changes) {
      console.log(`${kind === 'retire' ? 'move to backup' : kind}  ${rel}${backup ? '  (backup first)' : ''}`);
    }
    console.log(`${changes.length} changes. Nothing was changed.`);
    return;
  }
  applyChanges(base, changes, backupDir);
  const saved = changes.filter(({ kind, backup }) => kind === 'retire' || backup).length;
  if (saved) console.log(`${saved} old or edited files saved in ${backupDir}. Delete it when you no longer need it.`);
}

function resolveIdes(options, base) {
  const ides = [...new Set(options.ide?.split(',') ?? readManifest(base)?.ides ?? ['claude'])];
  const unknown = ides.filter((ide) => !IDES.includes(ide));
  if (unknown.length) throw new Error(`Unknown IDE: ${unknown.join(', ')}. Supported: ${IDES.join(', ')}.`);
  if (options.project && ides.includes('codex')) throw new Error('Codex reads skills from your home directory only. Drop --project.');
  return ides;
}

const COMMANDS = {
  install(options) {
    const base = scopeBase(options);
    const ides = resolveIdes(options, base);
    run(planInstall(base, ides), base, options);
    if (options['dry-run']) return 0;
    console.log(`nzm ${VERSION} installed in ${base} for ${ides.join(' + ')}. Restart your IDE session, then try /nzm-do.`);
    return 0;
  },
  uninstall(options) {
    const base = scopeBase(options);
    const changes = planUninstall(base);
    if (changes.length === 0) {
      console.log(`Nothing to remove in ${base}.`);
      return 0;
    }
    run(changes, base, options);
    if (!options['dry-run']) console.log(`nzm removed from ${base}. Your .planning/ and any project notes in .rcode/ were kept.`);
    return 0;
  },
  update(options) {
    const args = ['--yes', `${PACKAGE_NAME}@latest`, 'install'];
    if (options.project) args.push('--project');
    if (options.ide) args.push('--ide', resolveIdes(options, scopeBase(options)).join(','));
    if (options['dry-run']) args.push('--dry-run');
    // npx is a .cmd shim on Windows, which Node only starts through a shell.
    // Not run in the current directory: its .npmrc or node_modules could supply a different package.
    const result = spawnSync('npx', args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      cwd: os.homedir(),
      env: { ...process.env, [PROJECT_DIR_ENV]: scopeBase({ project: true }) },
    });
    if (result.error) throw new Error(`Could not run npx: ${result.error.message}`);
    return result.status ?? 1;
  },
  doctor,
};

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: 'boolean' },
      ide: { type: 'string' },
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  const [command, ...extra] = positionals;
  if (values.version || command === 'version') {
    console.log(VERSION);
    return 0;
  }
  if (values.help || !command || command === 'help') {
    console.log(HELP);
    return 0;
  }
  if (!Object.hasOwn(COMMANDS, command)) throw new Error(`Unknown command: ${command}. Run npx ${PACKAGE_NAME} help.`);
  if (extra.length) throw new Error(`Unexpected argument "${extra[0]}". Run npx ${PACKAGE_NAME} help.`);
  // Ignoring it would let "uninstall --ide codex" remove every IDE.
  if (values.ide !== undefined && command !== 'install' && command !== 'update') {
    throw new Error(`${command} covers every IDE and takes no --ide. To drop one, run npx ${PACKAGE_NAME} install --ide <the ones to keep>.`);
  }
  return COMMANDS[command](values);
}

try {
  process.exitCode = main();
} catch (err) {
  console.error(`nzm: ${err.message}`);
  process.exitCode = 1;
}
