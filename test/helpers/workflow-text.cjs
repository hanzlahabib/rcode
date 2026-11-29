'use strict';
// Workflows split into an orchestrator plus lazily-read step/on-demand files keep
// their behavioural text under rcode/workflows/<name>/{steps,on-demand}/*.md.
// Tests that assert on workflow instructions must see the core and every
// deferred file together (same contract the executor would eventually Read).
const fs = require('node:fs');
const path = require('node:path');

const WORKFLOWS_DIR = path.resolve(__dirname, '..', '..', 'rcode', 'workflows');

function readSortedMd(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
}

/**
 * @param {string} file workflow file name, e.g. 'plan.md' or 'execute-sprint.md'
 * @returns {string} core text followed by steps/ then on-demand/, each sorted
 */
function readWorkflowWithSteps(file) {
  const stem = file.replace(/\.md$/, '');
  const orchestrator = fs.readFileSync(path.join(WORKFLOWS_DIR, file), 'utf8');
  const steps = readSortedMd(path.join(WORKFLOWS_DIR, stem, 'steps'));
  const onDemand = readSortedMd(path.join(WORKFLOWS_DIR, stem, 'on-demand'));
  return [orchestrator, ...steps, ...onDemand].join('\n');
}

module.exports = { readWorkflowWithSteps, WORKFLOWS_DIR };
