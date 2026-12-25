'use strict';
/**
 * secret-scan.cjs — conservative, high-precision secret redaction shared by the
 * memory READ path (before injection) and the WRITE path (before persisting).
 * Redaction, not deletion: the reader can still see that something sensitive
 * existed. Stdlib only; ships to consumer projects.
 */
// Conservative, high-precision patterns. Redaction (not deletion) keeps the
// fact that something sensitive was there visible to the reader.
const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{20,}\b/g,
  /\bghp_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bnpm_[A-Za-z0-9]{30,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /(\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|private[_-]?key)\b\s*[:=]\s*)["']?[^\s"']{8,}["']?/gi,
  /(\b[A-Za-z]+:\/\/[^\s:@\/]+:)[^\s@\/]{4,}(@)/g,
];

/** @returns {{text:string, redactions:number}} */
function redactSecrets(text) {
  let n = 0;
  let out = String(text);
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (...m) => {
      n++;
      const groups = m.slice(1, -2).filter((g) => typeof g === 'string');
      // Keep the key/prefix group (e.g. "password:"), drop the value.
      if (groups.length && re.source.includes('password')) return `${groups[0]}[REDACTED]`;
      if (groups.length === 2) return `${groups[0]}[REDACTED]${groups[1]}`;
      return '[REDACTED]';
    });
  }
  return { text: out, redactions: n };
}

module.exports = { SECRET_PATTERNS, redactSecrets };
