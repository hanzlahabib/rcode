'use strict';
// Windows-shaped INPUTS (backslash paths, CRLF files) handled deterministically on any host. This is NOT native Windows
// validation: it proves the pure logic does not depend on forward slashes or LF, nothing more.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const lib = path.join(__dirname, '..', 'rcode', 'bin', 'lib');
const { route } = require(path.join(lib, 'route.cjs'));
const S = require(path.join(lib, 'scheduler.cjs'));
const { extractPaths, promptFacts } = require(path.join(lib, 'prompt-facts.cjs'));
const { lintPhaseDir } = require(path.join(lib, 'plan-lint.cjs'));
const { frontmatter } = require(path.join(lib, 'completion-guard.cjs'));
const L = require(path.join(lib, 'run-ledger.cjs'));
const D = require(path.join(lib, 'dispatch.cjs'));

test('router: backslash paths classify exactly like their forward-slash forms', () => {
  const cases = [['src\\auth\\login.ts', 'src/auth/login.ts'], ['db\\migrations\\0001_init.sql', 'db/migrations/0001_init.sql'], ['docs\\guide\\setup.md', 'docs/guide/setup.md'], ['.github\\workflows\\release.yml', '.github/workflows/release.yml'], ['scripts\\build.cjs', 'scripts/build.cjs']];
  for (const [win, posix] of cases) {
    const a = route({ intent: 'mutate', files: [win] }); const b = route({ intent: 'mutate', files: [posix] });
    assert.strictEqual(a.level, b.level, win); assert.deepStrictEqual(a.risk_signals, b.risk_signals, win);
  }
});

test('scheduler: claim overlap is the same for backslash and forward-slash claims', () => {
  assert.strictEqual(S.claimsOverlap('src\\auth', 'src/auth/x.ts'), true);
  assert.strictEqual(S.claimsOverlap('src\\**\\*.ts', 'src/deep/x.ts'), true);
  assert.strictEqual(S.claimsOverlap('lib\\a', 'src\\a'), false);
});

test('prompt facts: Windows paths are recognised, stray backslash escapes are not turned into paths', () => {
  assert.deepStrictEqual(extractPaths('fix src\\util\\format.ts please'), ['src/util/format.ts']);
  assert.deepStrictEqual(extractPaths('the log said a\\nb and c\\td'), []);
  assert.strictEqual(promptFacts('rename foo to bar in src\\util\\format.ts').files[0], 'src/util/format.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-xp-')); fs.mkdirSync(path.join(root, '.rcode'));
  assert.strictEqual(D.start(root, { prompt: 'rename foo to bar in src\\util\\format.ts' }).level, 'L1', 'a precise Windows path avoids the unknown-scope L2');
  assert.strictEqual(D.start(root, { prompt: 'fix the typo in docs\\guide\\setup.md' }).level, 'L0');
});

test('plan lint, frontmatter and the run ledger read CRLF files exactly like LF files', () => {
  const task = (id) => `<task id="${id}" type="auto">\n<title>t</title>\n<files>a.js</files>\n<action>do</action>\n<verify>\n  <automated>node -e 0</automated>\n</verify>\n<done>ok</done>\n</task>`;
  const plan = (id, deps) => ['---', `sprint: ${id}`, ...(deps.length ? ['depends_on:', ...deps.map((d) => `  - ${d}`)] : []), 'files_modified:', `  - ${id}.js`, 'must_haves:', '  truths: [x]', '---', '', '<tasks>', task(`${id}.01`), '</tasks>', ''].join('\n');
  const mk = (eol) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nizam-crlf-')); fs.writeFileSync(path.join(d, '9.1-SPRINT.md'), plan('9.1', []).replace(/\n/g, eol)); fs.writeFileSync(path.join(d, '9.2-SPRINT.md'), plan('9.2', ['9.1']).replace(/\n/g, eol)); return d; };
  const lf = lintPhaseDir(mk('\n')); const crlf = lintPhaseDir(mk('\r\n'));
  assert.deepStrictEqual(crlf, lf); assert.strictEqual(crlf.ok, true);
  assert.deepStrictEqual(frontmatter('---\r\nstatus: passed\r\nfalsification: upheld\r\n---\r\nbody'), { status: 'passed', falsification: 'upheld' });
  const events = [{ type: 'run_started', ts: new Date().toISOString() }, { type: 'task_ready', task_id: 'T1' }].map((e) => JSON.stringify(e)).join('\r\n') + '\r\n';
  const { events: parsed, skipped } = L.parseEvents(events);
  assert.strictEqual(parsed.length, 2); assert.strictEqual(skipped, 0);
});

test('the process-group kill is guarded for win32 and no new module hard-codes a POSIX-only shell construct', () => {
  const gate = fs.readFileSync(path.join(lib, 'gate-runner.cjs'), 'utf8');
  assert.match(gate, /process\.platform === 'win32' \? child\.pid : -child\.pid/);
  assert.match(gate, /detached: process\.platform !== 'win32'/);
  for (const f of ['run-ledger', 'run-lease', 'gate-runner', 'completion', 'scheduler', 'route', 'dispatch', 'wave-merge', 'plan-lint', 'protected-paths', 'push-approval', 'state-io']) {
    const code = fs.readFileSync(path.join(lib, `${f}.cjs`), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    assert.doesNotMatch(code, /shell:\s*true/, f); assert.doesNotMatch(code, /\/dev\/null/, f); assert.doesNotMatch(code, /['"`]\/tmp\b/, f); assert.doesNotMatch(code, /\bexecSync\(/, f);
  }
});
