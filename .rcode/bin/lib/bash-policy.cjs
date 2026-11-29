'use strict';
/**
 * bash-policy.cjs — P0-04: argv-level command policy for the bash-guard hook.
 *
 * Replaces regex-over-the-raw-string with: quote-aware splitting into
 * simple commands, recursive inspection of `bash -c` / `eval` / `$(...)` /
 * backticks, wrapper stripping (sudo/env/command/time/nice/nohup/xargs), and
 * git global-option resolution (-C, -c, --git-dir, ...) so `git -C . push` is
 * seen as `push`. Unparseable input that mentions a protected word fails
 * CLOSED (blocked), never open.
 *
 * NOT a sandbox: a same-user process can always do something this parser does
 * not model. It enforces repo conventions on well-formed agent commands.
 * Stdlib only; ships to consumer projects.
 */
const path = require('path');
const os = require('os');

const WRAPPERS = new Set(['sudo', 'env', 'command', 'time', 'nice', 'nohup', 'xargs', 'exec', 'builtin']);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
const RM_SAFE_TARGET = /^(?:\.\/)?(?:node_modules|dist|build|coverage|\.next|out|temp|tmp|\.rcode\/cache)(?:\/.*)?$/;
const PROTECTED_WORDS = /\b(git|gh|npm|pnpm|yarn|vercel|rm)\b/;

class Unparseable extends Error {}

/** Quote-aware split into simple commands, each a token array. Collects nested command strings. */
function parse(input, depth = 0) {
  if (depth > 4) throw new Unparseable('nesting too deep');
  const commands = [];
  let tokens = [];
  let cur = '';
  let has = false;
  let quote = null;
  const nested = [];
  const pushTok = () => { if (has) { tokens.push(cur); cur = ''; has = false; } };
  const pushCmd = () => { pushTok(); if (tokens.length) commands.push(tokens); tokens = []; };

  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quote === "'") { if (c === "'") quote = null; else { cur += c; } continue; }
    if (quote === '"') {
      if (c === '"') { quote = null; continue; }
      if (c === '\\' && i + 1 < input.length) { cur += input[++i]; continue; }
      if (c === '$' && input[i + 1] === '(') { const end = matchParen(input, i + 1); nested.push(input.slice(i + 2, end)); cur += input.slice(i, end + 1); i = end; continue; }
      if (c === '`') { const end = input.indexOf('`', i + 1); if (end < 0) throw new Unparseable('unterminated backtick'); nested.push(input.slice(i + 1, end)); cur += input.slice(i, end + 1); i = end; continue; }
      cur += c; continue;
    }
    if (c === "'" || c === '"') { quote = c; has = true; continue; }
    if (c === '\\') { if (i + 1 < input.length) { cur += input[++i]; has = true; } continue; }
    if (c === '$' && input[i + 1] === '(') { const end = matchParen(input, i + 1); nested.push(input.slice(i + 2, end)); cur += input.slice(i, end + 1); has = true; i = end; continue; }
    if (c === '`') { const end = input.indexOf('`', i + 1); if (end < 0) throw new Unparseable('unterminated backtick'); nested.push(input.slice(i + 1, end)); cur += input.slice(i, end + 1); has = true; i = end; continue; }
    if (c === '(' || c === ')' || c === '{' || c === '}') { if (cur === '' && !has) { pushCmd(); continue; } }
    if (c === ';' || c === '\n') { pushCmd(); continue; }
    if (c === '&' || c === '|') { if (input[i + 1] === c) i++; pushCmd(); continue; }
    if (c === '#' && !has) { while (i < input.length && input[i] !== '\n') i++; continue; }
    if (c === ' ' || c === '\t') { pushTok(); continue; }
    cur += c; has = true;
  }
  if (quote) throw new Unparseable('unterminated quote');
  pushCmd();
  for (const n of nested) commands.push(...parse(n, depth + 1));
  return commands;
}

function matchParen(s, open) {
  let d = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') d++;
    else if (s[i] === ')' && --d === 0) return i;
  }
  throw new Unparseable('unterminated $(');
}

/** Strip env assignments and wrappers; expand `bash -c '...'` / `eval ...` into more commands. */
function normalize(tokens, out, depth) {
  const env = {};
  let t = tokens.slice();
  for (;;) {
    while (t.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(t[0])) { const [k, ...v] = t.shift().split('='); env[k] = v.join('='); }
    if (t.length && WRAPPERS.has(path.basename(t[0]))) {
      t.shift();
      while (t.length && (t[0].startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(t[0]))) t.shift();
      continue;
    }
    break;
  }
  if (!t.length) return;
  const base = path.basename(t[0]);
  if (SHELLS.has(base)) {
    const ci = t.findIndex((x) => /^-[A-Za-z]*c[A-Za-z]*$/.test(x));
    if (ci >= 0 && t[ci + 1] != null) { for (const c of parse(t[ci + 1], depth + 1)) normalize(c, out, depth + 1); return; }
  }
  if (base === 'eval') { for (const c of parse(t.slice(1).join(' '), depth + 1)) normalize(c, out, depth + 1); return; }
  out.push({ argv: t, env });
}

/** Resolve `git [global opts] <sub> args`. */
function gitInvocation(argv) {
  let i = 1;
  const globals = { c: [], dir: null, gitDir: null };
  const withValue = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix', '--config-env']);
  while (i < argv.length && argv[i].startsWith('-')) {
    const a = argv[i];
    const [name, inline] = a.split('=');
    if (withValue.has(a)) { if (a === '-c') globals.c.push(argv[i + 1] || ''); if (a === '-C') globals.dir = argv[i + 1]; i += 2; continue; }
    if (a.startsWith('-c') && a.length > 2 && !a.startsWith('--')) { globals.c.push(a.slice(2)); i++; continue; }
    if (withValue.has(name) && inline !== undefined) { if (name === '--git-dir') globals.gitDir = inline; i++; continue; }
    i++; // --no-pager, -P, --bare, --paginate, ...
  }
  return { sub: argv[i], args: argv.slice(i + 1), globals };
}

const hasShort = (args, ch) => args.some((a) => /^-[A-Za-z]+$/.test(a) && a.includes(ch));
const hasLong = (args, name) => args.some((a) => a === name || a.startsWith(name + '='));

/**
 * @returns {Array<{kind:string, reason:string, guidance?:string}>} findings; empty = allowed.
 * kind 'push' = needs approval; every other kind is a hard block.
 * OPT-05: `blockGitAddAll` is OFF by default (consumer projects use `git add .`
 * routinely); enable via `hooks.bash_guard.block_git_add_all: true`.
 */
function analyze(command, { rmTmp = os.tmpdir(), blockGitAddAll = false } = {}) {
  const findings = [];
  let commands;
  try {
    commands = [];
    for (const c of parse(command)) normalize(c, commands, 0);
  } catch (e) {
    if (e instanceof Unparseable && /\bpush\b|--force|reset\s+--hard|publish|merge/.test(command) && PROTECTED_WORDS.test(command)) {
      return [{ kind: 'unparseable', reason: `command could not be parsed safely (${e.message}) and mentions a protected operation`,
        guidance: 'Rewrite it as a plain, single command.' }];
    }
    if (e instanceof Unparseable) return [];
    throw e;
  }
  for (const { argv, env } of commands) {
    const prog = path.basename(argv[0]);
    if (argv[0].startsWith('$') && argv.slice(1).some((a) => a === 'push' || a === 'publish')) {
      findings.push({ kind: 'unparseable', reason: 'command name comes from a shell variable next to a protected verb' });
    }
    if (argv.includes('--no-verify')) findings.push({ kind: 'no-verify', reason: '--no-verify bypasses git hooks.', guidance: 'Fix the underlying hook failure instead of skipping it.' });
    if (prog === 'git') analyzeGit(argv, env, findings, { blockGitAddAll });
    else if (prog === 'gh') analyzeGh(argv, findings);
    else if (['npm', 'pnpm', 'yarn', 'bun'].includes(prog)) {
      if (argv.slice(1).includes('publish')) findings.push({ kind: 'publish', reason: `${prog} publish is an outward-facing release.`, guidance: 'A human must publish.' });
    } else if (prog === 'vercel') {
      if (argv.includes('--prod') || argv.includes('--prebuilt') && argv.includes('--prod')) findings.push({ kind: 'deploy', reason: 'vercel --prod deploys to production.', guidance: 'A human must deploy.' });
    } else if (prog === 'rm') analyzeRm(argv, rmTmp, findings);
  }
  return findings;
}

function isGitAddAll(args) {
  // `git add -A` / `--all` / `-u` / bare `.` — blanket stage, not a named path.
  if (hasLong(args, '--all') || hasShort(args, 'A') || hasLong(args, '--update') || hasShort(args, 'u')) return true;
  const paths = args.filter((a) => !a.startsWith('-'));
  return paths.length === 1 && paths[0] === '.';
}

function analyzeGit(argv, env, findings, { blockGitAddAll = false } = {}) {
  const { sub, args, globals } = gitInvocation(argv);
  if (globals.c.some((kv) => /^core\.hookspath=/i.test(kv))) findings.push({ kind: 'no-verify', reason: 'git -c core.hooksPath=... disables hooks.' });
  if (globals.c.some((kv) => /^alias\./i.test(kv))) findings.push({ kind: 'alias', reason: 'git -c alias.* can disguise a protected command.' });
  switch (sub) {
    case 'push': {
      const force = hasLong(args, '--force') || hasLong(args, '--force-with-lease') || hasLong(args, '--force-if-includes') || hasShort(args, 'f')
        || args.some((a) => !a.startsWith('-') && a.startsWith('+'));
      const destructive = hasLong(args, '--mirror') || hasLong(args, '--delete') || hasShort(args, 'd') || args.some((a) => /^:[^:]+$/.test(a));
      if (force) findings.push({ kind: 'force-push', reason: 'git push --force is never permitted.', guidance: 'A human must run a force-push manually. See AGENTS.md.' });
      else if (destructive) findings.push({ kind: 'force-push', reason: 'git push --mirror/--delete/:ref deletes remote refs.', guidance: 'A human must run this manually.' });
      else findings.push({ kind: 'push', reason: 'git push requires explicit human approval.', env, dir: globals.dir });
      break;
    }
    case 'add':
      if (blockGitAddAll && isGitAddAll(args)) {
        findings.push({
          kind: 'git-add-all',
          reason: 'git add -A|. is blocked when hooks.bash_guard.block_git_add_all is true.',
          guidance: 'Stage specific paths: `git add <file>` (this repo\'s AGENTS.md rule).',
        });
      }
      break;
    case 'reset': if (hasLong(args, '--hard')) findings.push({ kind: 'destructive', reason: 'git reset --hard discards uncommitted work.', guidance: 'Confirm with the user; they should run it manually if intended.' }); break;
    case 'clean': if (hasShort(args, 'f') || hasLong(args, '--force')) findings.push({ kind: 'destructive', reason: 'git clean -f permanently deletes untracked files.', guidance: 'Confirm with the user; they should run it manually if intended.' }); break;
    case 'branch': if (hasShort(args, 'D') || ((hasShort(args, 'd') || hasLong(args, '--delete')) && (hasShort(args, 'f') || hasLong(args, '--force')))) findings.push({ kind: 'destructive', reason: 'git branch -D force-deletes a branch.', guidance: 'Confirm with the user.' }); break;
    case 'worktree': if (args[0] === 'remove' && (hasShort(args, 'f') || hasLong(args, '--force'))) findings.push({ kind: 'destructive', reason: 'git worktree remove --force discards a worktree with changes.' }); break;
    case 'checkout': if (args.includes('--') || args.includes('.')) findings.push({ kind: 'destructive', reason: 'git checkout -- / . discards working-tree changes.' }); break;
    case 'restore': if (!hasLong(args, '--staged') || hasLong(args, '--worktree')) findings.push({ kind: 'destructive', reason: 'git restore discards working-tree changes.' }); break;
    case 'stash': if (['drop', 'clear'].includes(args[0])) findings.push({ kind: 'destructive', reason: `git stash ${args[0]} permanently drops stashed work.` }); break;
    case 'commit': if (hasShort(args, 'n')) findings.push({ kind: 'no-verify', reason: 'git commit -n is --no-verify.', guidance: 'Fix the underlying hook failure instead of skipping it.' }); break;
    default: break;
  }
}

function analyzeGh(argv, findings) {
  const rest = argv.slice(1).filter((a) => !a.startsWith('-'));
  if (rest[0] === 'pr' && rest[1] === 'merge') findings.push({ kind: 'merge', reason: 'gh pr merge merges into a shared branch.', guidance: 'A human must merge.' });
  if (rest[0] === 'repo' && rest[1] === 'delete') findings.push({ kind: 'destructive', reason: 'gh repo delete is irreversible.' });
  if (rest[0] === 'release' && rest[1] === 'create') findings.push({ kind: 'publish', reason: 'gh release create publishes a release.', guidance: 'A human must publish.' });
}

function analyzeRm(argv, rmTmp, findings) {
  const tokens = argv.slice(1);
  const flags = tokens.filter((t) => /^-[a-zA-Z]+$/.test(t)).join('') + (tokens.includes('--recursive') ? 'r' : '') + (tokens.includes('--force') ? 'f' : '');
  if (!(/r/i.test(flags) && /f/.test(flags))) return;
  const targets = tokens.filter((t) => !t.startsWith('-'));
  const unsafe = targets.length === 0 || targets.some((t) => {
    if (t.startsWith(rmTmp + path.sep)) return false;
    if (t.includes('..') || t.includes('*')) return true;
    if (t.startsWith('/') || t.startsWith('~') || t === '.') return true;
    return !RM_SAFE_TARGET.test(t);
  });
  if (unsafe) findings.push({ kind: 'rm', reason: `rm -rf targets a path outside the safe allowlist: ${targets.join(', ') || '(none)'}`, guidance: `Safe targets: node_modules, dist, build, temp, ${rmTmp}${path.sep}*. Confirm anything else with the user.` });
}

module.exports = { analyze, parse, PROTECTED_WORDS };
