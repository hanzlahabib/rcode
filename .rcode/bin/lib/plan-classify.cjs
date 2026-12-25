'use strict';
/**
 * plan-classify.cjs — frontend/backend/full-stack classification of a file list (+ objective), shared by
 * `rcode-tools classify-plan` and the dispatch engine so there is ONE specialist-selection rule.
 * Token matching, never substrings: `scripts/build.cjs` is not UI, `src/rapid/x.ts` is not API (OPT-04).
 */
function pathTokens(file) {
  return String(file || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}
const FRONTEND_TOKENS = new Set(['client', 'ui']);
const BACKEND_TOKENS = new Set(['api', 'server', 'db', 'service', 'services']);

function matchesFrontendGlob(file) {
  if (/\.(tsx|jsx|css)$/i.test(String(file || ''))) return true;
  return pathTokens(file).some((t) => FRONTEND_TOKENS.has(t));
}
function matchesBackendGlob(file) {
  return pathTokens(file).some((t) => BACKEND_TOKENS.has(t));
}

const CLASSIFY_PLAN_ROUTE = { frontend: 'rcode-haitham', backend: 'rcode-yousef', 'full-stack': 'rcode-hanzla', other: 'rcode-executor' };

function classifyPlanFiles(files, objective) {
  const list = Array.isArray(files) ? files : [];
  const touchesFrontend = list.some(matchesFrontendGlob);
  const touchesBackend = list.some(matchesBackendGlob);
  let classification;
  if (touchesFrontend && touchesBackend) classification = 'full-stack';
  else if (touchesFrontend) classification = 'frontend';
  else if (touchesBackend) classification = 'backend';
  else classification = 'other';

  if (classification === 'other') {
    const obj = String(objective || '').toLowerCase();
    const frontendKeywords = ['react', 'component', 'ui', 'css', 'tailwind', 'frontend', 'client-side', 'accessibility', 'a11y'];
    const backendKeywords = ['api', 'endpoint', 'database', 'schema', 'service', 'queue', 'backend', 'server-side'];
    // Whole-word match: 'ui' must not hit 'build'/'required', 'api' must not hit 'rapid'.
    const hasWord = (k) => new RegExp(`(?:^|[^a-z0-9])${k.replace(/[-]/g, '\\-')}(?:$|[^a-z0-9])`).test(obj);
    if (frontendKeywords.some(hasWord)) classification = 'frontend';
    else if (backendKeywords.some(hasWord)) classification = 'backend';
  }
  return classification;
}

module.exports = { pathTokens, matchesFrontendGlob, matchesBackendGlob, classifyPlanFiles, CLASSIFY_PLAN_ROUTE };
