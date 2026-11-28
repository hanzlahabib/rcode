/**
 * Skill description budget — context-window guard.
 *
 * Long descriptions in `.claude/skills/*\/SKILL.md` frontmatter get
 * loaded into every Claude Code session, eating context budget before
 * the user types a word. Hard cap: 100 chars per description.
 *
 * Today 30 of 105 skills exceed the budget — top offender is 449 chars.
 * Rather than fail the build outright, this test snapshots current
 * count and ratchets down: any new violation bumps the count above the
 * baseline and fails CI. Trimming an offender drops the count and
 * passes a tighter snapshot. Either direction is visible.
 *
 * Cleanup tracked in #484-adjacent (see refactor consolidation issue).
 *
 * Run: node --test test/skill-description-budget.test.cjs
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
// 200 = the design hard cap set by token diet T1 (#1102), the same cap the source-tree gate below enforces. The original 100 (2026-04-30)
// predates it and was already unmeetable: 79 shipped skills sit at 100-167 chars by design.
const HARD_CAP_CHARS = 200;

// Snapshot: current count of skills exceeding HARD_CAP_CHARS, captured
// 2026-04-30 against 105 installed skills. Drop this number whenever
// you trim a description; never raise it.
const BASELINE_OFFENDERS = 0;

/**
 * The skills directory under audit. Hermetic: a full-profile install of THIS
 * package into a throwaway project, so the result depends on what the repo
 * ships and not on whatever copy happens to sit in the developer's own
 * ~/.claude/skills (generated, machine-specific, and unrelated to the diff).
 */
let installed = null;
function resolveSkillsDir() {
  if (installed !== null) return installed || null;
  const { spawnSync } = require('child_process');
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'rcode-skill-budget-'));
  const home = path.join(proj, '_home');
  fs.mkdirSync(home);
  const r = spawnSync(process.execPath, [path.join(PROJECT_ROOT, 'cli', 'install.js'), proj, '--yes', '--ide', 'claude', '--no-update-check', '--profile', 'full'],
    { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  const dir = path.join(proj, '.claude', 'skills');
  // A failed install must fail the test: returning null here would make every assertion below pass vacuously.
  if (r.status !== 0 || !fs.existsSync(dir)) throw new Error(`hermetic skill install failed (status ${r.status}): ${(r.stderr || r.stdout || '').slice(-300)}`);
  installed = dir;
  return installed;
}

function countOffenders() {
  const dir = resolveSkillsDir();
  if (!dir) return { total: 0, offenders: [] };
  let total = 0;
  const offenders = [];
  for (const d of fs.readdirSync(dir)) {
    if (!d.startsWith('rcode-')) continue;
    const f = path.join(dir, d, 'SKILL.md');
    if (!fs.existsSync(f)) continue;
    total++;
    const text = fs.readFileSync(f, 'utf8');
    const m = text.match(/^description:\s*(.+)$/m);
    if (!m) continue;
    let desc = m[1].trim();
    // Strip surrounding quotes if present
    if ((desc.startsWith('"') && desc.endsWith('"')) ||
        (desc.startsWith("'") && desc.endsWith("'"))) {
      desc = desc.slice(1, -1);
    }
    if (desc.length > HARD_CAP_CHARS) offenders.push({ skill: d, length: desc.length });
  }
  return { total, offenders };
}

test('installed skill count is non-trivial (sanity)', () => {
  if (!resolveSkillsDir()) return; // neither project nor global has rcode skills — skip
  const { total } = countOffenders();
  // Post-rebrand (2026-05-25): install ships 49 rcode-* skills to .claude/skills/.
  // Threshold lowered from >50 to >40 to reflect the condensed catalog while still
  // catching real install drift (a missing-skill regression would drop count well below 40).
  assert.ok(total > 40, `expected >40 skills, got ${total} — install drift?`);
});

test('skill description over-budget count does not exceed baseline', () => {
  if (!resolveSkillsDir()) return; // no skills installed — skip
  const { offenders } = countOffenders();
  if (offenders.length > BASELINE_OFFENDERS) {
    offenders.sort((a, b) => b.length - a.length);
    const top = offenders.slice(0, 10).map((o) => `  ${o.length}: ${o.skill}`).join('\n');
    assert.fail(
      `Skill description budget regressed: ${offenders.length} skills exceed ${HARD_CAP_CHARS} chars ` +
        `(baseline: ${BASELINE_OFFENDERS}).\n\nTop offenders:\n${top}\n\n` +
        `Trim the description to ≤${HARD_CAP_CHARS} chars or move detail to the SKILL body.`,
    );
  }
  // Encourage ratcheting down — print current count if it's below baseline
  if (offenders.length < BASELINE_OFFENDERS) {
    // eslint-disable-next-line no-console
    console.log(
      `# skill-description-budget: ${offenders.length} offenders ` +
        `(baseline ${BASELINE_OFFENDERS}). Drop BASELINE_OFFENDERS in this test.`,
    );
  }
});

// Source-tree gate (token diet T1, #1102): the installed-skills check above is
// vacuous when nothing is installed, so also cap the SOURCE descriptions that
// feed the Claude Code skill listing (name + description cost tokens in every
// session). 200 chars = design hard cap; target is ~160.
const SOURCE_CAP_CHARS = 200;

function sourceSkillFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sourceSkillFiles(p, out);
    else if (e.name === 'SKILL.md') out.push(p);
  }
  return out;
}

test('source skill descriptions stay within the 200-char listing cap', () => {
  const files = sourceSkillFiles(path.join(PROJECT_ROOT, 'rcode', 'skills'));
  assert.ok(files.length > 90, `expected >90 source skills, got ${files.length}`);
  const offenders = [];
  for (const f of files) {
    const m = fs.readFileSync(f, 'utf8').match(/^description:\s*"(.*)"\s*$/m);
    if (!m) { offenders.push(`${path.relative(PROJECT_ROOT, f)}: description is not a single-line double-quoted scalar`); continue; }
    const len = JSON.parse(`"${m[1]}"`).length;
    if (len > SOURCE_CAP_CHARS) offenders.push(`${path.relative(PROJECT_ROOT, f)}: ${len} chars`);
  }
  assert.deepStrictEqual(offenders, []);
});
