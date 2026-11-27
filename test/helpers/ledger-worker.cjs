'use strict';
// Child process used by the ledger tests. argv: <mode> <dir> ...
const path = require('path');
const lib = path.join(__dirname, '..', '..', 'rcode', 'bin', 'lib');
const L = require(path.join(lib, 'run-ledger.cjs'));
const Lease = require(path.join(lib, 'run-lease.cjs'));
const [mode, dir, a, b] = process.argv.slice(2);

if (mode === 'append') {
  for (let i = 0; i < Number(b); i++) L.appendEvent(dir, { type: 'task_ready', task_id: `${a}-${i}` });
} else if (mode === 'claim') {
  const r = Lease.claim(dir, { task_id: a, agent: b });
  process.stdout.write(JSON.stringify(r));
} else if (mode === 'hang-after-claim') {
  // Claims with a short ttl, announces, then stalls forever (parent SIGKILLs it).
  const r = Lease.claim(dir, { task_id: a, agent: b, ttl_s: 1 });
  process.stdout.write(JSON.stringify(r) + '\n');
  setInterval(() => {}, 1000);
}
