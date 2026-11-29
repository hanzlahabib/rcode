'use strict';
// OPT-02: listed workflows must use state brief / state get, never cat the raw state file.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const WF = path.join(__dirname, '..', 'rcode', 'workflows');
const TARGETS = ['council.md', 'pause-work.md', 'stats.md', 'session-report.md', 'diff.md'];

for (const name of TARGETS) {
  test(`${name}: no raw cat of state.json; uses state brief or state get`, () => {
    const t = fs.readFileSync(path.join(WF, name), 'utf8');
    assert.ok(!/cat\s+\.rcode\/state\.json/.test(t), `${name} still cats raw state.json`);
    assert.ok(/state brief|state get/.test(t), `${name} must call state brief or state get`);
  });
}
