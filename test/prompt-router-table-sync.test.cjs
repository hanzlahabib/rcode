/**
 * Drift guard: assert every command in INTENT_TABLE exists as a route in
 * orva/workflows/do.md's routing table.
 *
 * If someone renames or removes a row in do.md without updating INTENT_TABLE
 * (or vice-versa), this test fails — turning silent drift into a loud failure.
 *
 * Run: node --test test/prompt-router-table-sync.test.cjs
 *
 * Sprint 38.3.2 (#892)
 */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DO_MD = path.join(ROOT, 'orva', 'workflows', 'do.md');
const HOOKS = path.join(ROOT, 'orva', 'bin', 'orva-hooks.cjs');

/**
 * Parse the routing table slice from do.md.
 *
 * Strategy: find the header line ("| If the text describes..."), then collect
 * rows until the first line that starts with "If no rule matches" (the
 * boundary the sprint spec calls out). Extract every backtick-quoted
 * `/orva-*` token from the middle (Route) column and strip flags/args so
 * `/orva-review --karpathy` → `/orva-review`.
 *
 * Returns a Set<string> of base command names.
 */
function parseDoMdRoutes(doMdText) {
  const lines = doMdText.split('\n');

  // Find the header row — anchors the table start
  const headerIdx = lines.findIndex((l) => l.includes('| If the text describes'));
  if (headerIdx === -1) {
    throw new Error('do.md routing table header not found — parser needs updating');
  }

  // Collect table body lines until the "fall back" boundary or end of table
  const tableLines = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    // Stop at the explicit boundary called out in the sprint spec
    if (/^If no rule matches/i.test(line.trim())) break;
    // Only keep lines that look like table rows (start with |) — skip separator rows
    if (line.startsWith('|') && !/^\|[-| ]+\|/.test(line)) {
      tableLines.push(line);
    }
  }

  // Extract all backtick-quoted `/orva-*` tokens from each row.
  // A row has the shape: | description | `/orva-cmd [--flag]` | reason |
  // We extract every `/orva-[a-z-]+` from backtick spans in any column.
  const routeSet = new Set();
  const tokenRe = /`(\/orva-[a-z][a-z0-9-]*(?:\s+[^`]*)?)`/g;
  for (const row of tableLines) {
    let m;
    while ((m = tokenRe.exec(row)) !== null) {
      // Strip flags/args: `/orva-review --karpathy` → `/orva-review`
      const base = m[1].trim().split(/\s+/)[0];
      routeSet.add(base);
    }
  }

  return { routeSet, tableLineCount: tableLines.length };
}

test('do.md routing table parser finds a non-empty command set (sanity)', () => {
  const text = fs.readFileSync(DO_MD, 'utf8');
  const { routeSet, tableLineCount } = parseDoMdRoutes(text);

  assert.ok(
    tableLineCount >= 5,
    `Routing table slice has only ${tableLineCount} rows — parser may have broken`
  );
  assert.ok(
    routeSet.size >= 5,
    `Only ${routeSet.size} /orva-* commands found in do.md routing table — parser may have broken`
  );
});

// ── Reverse drift guard ────────────────────────────────────────────────────────
// This test guards against NEW do.md routes being silently added without a
// conscious decision to either cover them in INTENT_TABLE or add them to this
// allowlist. It does NOT fail when a known-uncovered route is absent — partial
// INTENT_TABLE coverage is intentional (see sprint 38 spec). It DOES fail when
// a route appears in do.md that is neither in INTENT_TABLE nor in the allowlist,
// because that means a maintainer added a route without making a coverage choice.
//
// To add a new do.md route: either add a matching INTENT_TABLE entry (preferred)
// or add the route to KNOWN_UNCOVERED_ROUTES below with a justification comment.
const KNOWN_UNCOVERED_ROUTES = new Set([
  '/orva-add-tests',          // targeted add — not a free-prompt trigger
  '/orva-autonomous',         // explicit command, no natural-language nudge needed
  '/orva-complete-milestone', // lifecycle event — user knows when to run it
  '/orva-council',            // routed to from classifier fallback, not keyword
  '/orva-create-story',       // granular — user reaches via epics-stories flow
  '/orva-dev-story',          // implementation detail — reached via story flow
  '/orva-do',                 // the router itself — never routes to itself
  '/orva-execute',            // explicit execution command
  '/orva-list-plans',         // status-query — user-driven, not prompt-triggered
  '/orva-note',               // single-word captures — too broad to keyword-match safely
  '/orva-phase',              // bare integer dispatch; handled by slash router
  '/orva-plan-milestone-gaps',// post-planning utility — user-driven
  '/orva-prfaq',              // ideation command — reaches via brainstorm or direct
  '/orva-progress',           // status-query — user-driven
  '/orva-quick',              // small-task shortcut — any prompt could qualify
  '/orva-resume-work',        // session-restore — explicit intent
  '/orva-sprint-status',      // status-query — user-driven
  '/orva-verify-work',        // post-build review — user-driven
]);

test('new do.md routes not in INTENT_TABLE must be in the known-uncovered allowlist', () => {
  // This test catches when a route is added to do.md in a future phase without
  // updating either INTENT_TABLE (coverage) or KNOWN_UNCOVERED_ROUTES (allowlist).
  const doMdText = fs.readFileSync(DO_MD, 'utf8');
  const { routeSet } = parseDoMdRoutes(doMdText);

  const { INTENT_TABLE } = require(HOOKS);
  const covered = new Set(INTENT_TABLE.map((e) => e.command.trim().split(/\s+/)[0]));

  // Routes in do.md that are neither covered nor allowlisted — these are new and
  // require a conscious coverage decision.
  const unaccounted = [];
  for (const route of routeSet) {
    if (!covered.has(route) && !KNOWN_UNCOVERED_ROUTES.has(route)) {
      unaccounted.push(route);
    }
  }

  assert.strictEqual(
    unaccounted.length,
    0,
    [
      `${unaccounted.length} do.md route(s) are neither covered by INTENT_TABLE nor listed in`,
      `KNOWN_UNCOVERED_ROUTES in test/prompt-router-table-sync.test.cjs:`,
      ...unaccounted.map((r) => `  ${r}`),
      '',
      'Either add a matching INTENT_TABLE entry in orva/bin/orva-hooks.cjs',
      'or add the route to KNOWN_UNCOVERED_ROUTES with a justification comment.',
    ].join('\n')
  );
});

test('every INTENT_TABLE command exists as a route in do.md routing table', () => {
  const doMdText = fs.readFileSync(DO_MD, 'utf8');
  const { routeSet } = parseDoMdRoutes(doMdText);

  // Import INTENT_TABLE — guarded export added in 38.3.1 ensures no CLI side-effect
  const { INTENT_TABLE } = require(HOOKS);

  assert.ok(
    Array.isArray(INTENT_TABLE) && INTENT_TABLE.length > 0,
    'INTENT_TABLE must be a non-empty array'
  );

  const misses = [];
  for (const entry of INTENT_TABLE) {
    // Strip flags/args: `/orva-review --karpathy` → `/orva-review`
    const base = entry.command.trim().split(/\s+/)[0];
    if (!routeSet.has(base)) {
      misses.push(`  ${base}  (intent: ${entry.intent})`);
    }
  }

  assert.strictEqual(
    misses.length,
    0,
    [
      `${misses.length} INTENT_TABLE command(s) not found in orva/workflows/do.md routing table:`,
      ...misses,
      '',
      'Either add the missing command to the do.md routing table (lines ~285-320)',
      'or remove/rename it in INTENT_TABLE in orva/bin/orva-hooks.cjs.',
    ].join('\n')
  );
});
