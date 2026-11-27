/**
 * host-guard.js — P0-07: request-origin checks shared by the dashboard and the
 * orchestrator. Binding to 127.0.0.1 is not enough on its own: a web page the
 * user visits can DNS-rebind a hostname to 127.0.0.1 and talk to the server as
 * "same origin". Both checks below defeat that:
 *
 *   hostAllowed         the Host header must be localhost / 127.0.0.1 / [::1]
 *                       (a rebound name such as evil.example is refused)
 *   sameOriginProof     the token endpoint needs POSITIVE proof the caller is
 *                       this dashboard's own page: a matching Origin/Referer, or
 *                       Sec-Fetch-Site: same-origin. A bare request with none
 *                       of those (curl, a script, an old "missing Origin is
 *                       fine" path) is refused.
 */
'use strict';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function hostnameOf(hostHeader) {
  const h = String(hostHeader || '').trim().toLowerCase();
  if (!h) return null;
  if (h.startsWith('[')) { const end = h.indexOf(']'); return end === -1 ? null : h.slice(0, end + 1); }
  return h.split(':')[0];
}

/** @param {number[]} ports ports this server (or its sibling) legitimately answers on */
function hostAllowed(req, ports = []) {
  const raw = String((req.headers || {}).host || '');
  const name = hostnameOf(raw);
  if (!name || !LOOPBACK.has(name)) return false;
  const m = raw.match(/:(\d+)$/);
  if (m && ports.length && !ports.includes(Number(m[1]))) return false;
  return true;
}

function sameOriginProof(req, ports = []) {
  const h = req.headers || {};
  const candidate = h.origin || h.referer;
  if (candidate) {
    try {
      const u = new URL(candidate);
      return LOOPBACK.has(u.hostname.startsWith('[') ? u.hostname : u.hostname.toLowerCase()) && (!ports.length || ports.includes(Number(u.port || 80)));
    } catch { return false; }
  }
  return String(h['sec-fetch-site'] || '').toLowerCase() === 'same-origin';
}

module.exports = { hostAllowed, sameOriginProof, LOOPBACK };
