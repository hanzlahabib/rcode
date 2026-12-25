'use strict';
// OPT-02: council.md promises a < 2k-token context block, so it must not cat the raw state file.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

test('council.md reads state through `state brief`, not a raw cat of state.json', () => {
  const t = fs.readFileSync(path.join(__dirname, '..', 'rcode', 'workflows', 'council.md'), 'utf8');
  assert.ok(!/cat \.rcode\/state\.json/.test(t), 'raw cat of state.json');
  assert.match(t, /state brief/);
});
