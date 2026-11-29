'use strict';
/** FIXLIST #19 — Python 3.10+ probe (stdlib-only). */
const { test } = require('node:test');
const assert = require('node:assert');
const { probePython310 } = require('../cli/lib/python-probe.cjs');

test('probePython310 returns ok or warn with a useful message', () => {
  const r = probePython310();
  assert.strictEqual(r.label, 'Python ≥ 3.10');
  assert.ok(['ok', 'warn'].includes(r.status), `status=${r.status}`);
  assert.match(r.message, /python|3\.\d+|not found/i);
});
