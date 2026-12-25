'use strict';
// OPT-17: refuse an unbounded Read of a big text file. A whole-file read of a 1 MB log or lockfile costs ~250k tokens
// and is almost never what the task needs; a ranged read (offset/limit) or a search is. Pure decision + one stat.
const fs = require('node:fs');
const path = require('node:path');

// 128 KiB ~= 32k tokens at chars/4: above this a whole-file read is rarely intentional, below it the guard stays out
// of the way of normal source files (the biggest hand-written modules in this repo are well under it).
const MAX_UNBOUNDED_BYTES = 128 * 1024;
// Types the Read tool renders itself (images, PDFs by page, notebooks): size is not the token cost there.
const RENDERED = /\.(?:png|jpe?g|gif|webp|bmp|ico|pdf|ipynb)$/i;

function check(cwd, input, { maxBytes = MAX_UNBOUNDED_BYTES } = {}) {
  const file = input && (input.file_path || input.path);
  if (!file || typeof file !== 'string') return { blocked: false };
  if (input.offset != null || input.limit != null || input.pages != null || input.allow_large === true) return { blocked: false };
  if (RENDERED.test(file)) return { blocked: false };
  let size;
  try { size = fs.statSync(path.resolve(cwd, file)).size; } catch { return { blocked: false }; }
  if (size <= maxBytes) return { blocked: false };
  const kb = Math.round(size / 1024);
  return { blocked: true, size, reason: `${file} is ${kb} KB (~${Math.round(size / 4 / 1000)}k tokens); read it in ranges (offset/limit) or search it (Grep) instead` };
}

module.exports = { check, MAX_UNBOUNDED_BYTES };
