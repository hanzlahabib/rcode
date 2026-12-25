'use strict';
/**
 * gate-mutation.cjs — P2-06: the honest-gate check. A gate that cannot fail is not a gate.
 *
 * Run the gate on the clean tree (it must pass), apply a caller-specified BREAK to one file, run it again,
 * then restore the file byte-for-byte. Verdicts:
 *   honest        passed clean, FAILED once the tree was broken   -> the gate can detect that class of break
 *   vacuous       passed clean AND still passed on the broken tree -> the gate would wave this break through
 *   not-applicable the gate did not pass on the clean tree          -> nothing to compare
 *   inconclusive  the broken run was timeout/unavailable            -> not evidence either way
 * The break is a plain text edit (replace `find` with `replace`, or append `append`); the file is restored in a
 * finally block, and a restore that does not byte-match is reported as an error, never swallowed. Both runs write
 * ordinary gate evidence, so the trail shows exactly what was mutated and what each run saw. Stdlib only.
 */
const fs = require('fs');
const path = require('path');
const G = require('./gate-runner.cjs');

function applyBreak(original, { find, replace, append }) {
  if (typeof append === 'string') return original + append;
  if (typeof find === 'string' && typeof replace === 'string') {
    if (!original.includes(find)) throw new Error(`mutation target text not found: ${JSON.stringify(find.slice(0, 60))}`);
    return original.replace(find, () => replace);
  }
  throw new Error('a break needs either {append} or {find, replace}');
}

async function mutationCheck(root, runDir, { gate_id, file, find, replace, append }) {
  const abs = path.resolve(root, file);
  const rel = path.relative(root, abs);
  if (!file || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('the mutated file must be inside the project');
  const original = fs.readFileSync(abs);
  const broken = applyBreak(original.toString('utf8'), { find, replace, append });
  if (broken === original.toString('utf8')) throw new Error('the break did not change the file');

  const clean = await G.runGate(root, runDir, { gate_id });
  if (clean.status !== 'passed') return { verdict: 'not-applicable', file: rel, clean_status: clean.status, mutated_status: null };

  let mutated;
  try {
    fs.writeFileSync(abs, broken);
    mutated = await G.runGate(root, runDir, { gate_id });
  } finally {
    fs.writeFileSync(abs, original);
    if (Buffer.compare(fs.readFileSync(abs), original) !== 0) throw new Error(`could not restore ${rel} after the mutation check; restore it from git`);
  }
  const verdict = mutated.status === 'failed' ? 'honest' : mutated.status === 'passed' ? 'vacuous' : 'inconclusive';
  return {
    verdict, file: rel, clean_status: clean.status, mutated_status: mutated.status,
    clean_evidence: clean.evidence_path, mutated_evidence: mutated.evidence_path,
  };
}

module.exports = { mutationCheck };
