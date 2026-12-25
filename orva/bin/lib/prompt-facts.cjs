'use strict';
/**
 * prompt-facts.cjs — deterministic extraction of routing FACTS from a user prompt: intent, mentioned paths and risk
 * topics. No model call. Unknown stays unknown (the router then treats a mutation as L2+). A bare continuation
 * ("yes", "go ahead") is flagged so it never resets the current dispatch. English plus common Roman-Urdu verbs.
 */
const READ_START = /^\s*(?:please\s+|zara\s+)?(?:explain|explore|what|what's|why|how|where|which|who|when|show|list|describe|summari[sz]e|walk me through|tell me|can you (?:explain|tell|show|summari[sz]e)|do you know|is there|are there|kya|kaise|kyun|kyu|kahan|batao|samjhao)\b/i;
const MUTATE = /\b(?:debug|investigate|diagnose|troubleshoot|fix|add|implement|build|create|refactor|rename|change|update|remove|delete|migrate|write|make|convert|replace|move|set\s?up|install|upgrade|rewrite|optimi[sz]e|integrate|wire|ship|deploy|bana(?:o|do)?|badlo|hatao|likho|kar\s?do|karo)\b/i;
const FOLLOWUP = /^\s*(?:yes|y|yep|ok|okay|k|go|go ahead|continue|proceed|sure|do it|thanks|thank you|haan|han|ji|theek hai|chalo|aage barho|resume)\b[\s.!]*$/i;

const TOPICS = {
  auth: /\b(?:auth\w*|login|log in|logout|oauth|sso|jwt|session\s+(?:token|cookie|handling)|password|passkey|permission\w*|rbac|2fa|mfa)\b/i,
  payments: /\b(?:payment\w*|billing|stripe|paypal|checkout|invoice\w*|subscription\w*|refund\w*)\b/i,
  migration: /\b(?:migrat\w+|schema change|alter table|drop table|data backfill|backfill)\b/i,
  secrets: /\b(?:secret\w*|api[ _-]?key|credential\w*|private key|\.env\b|token rotation)\b/i,
  crypto: /\b(?:encrypt\w*|decrypt\w*|crypto\w*|hmac|signing key|certificate)\b/i,
  infra: /\b(?:deploy\w*|terraform|kubernetes|k8s|helm|docker(?:file)?|ci\/cd|github actions|production|nginx|dns)\b/i,
  destructive: /\b(?:rm -rf|wipe|delete (?:all|the database|everything|data)|drop database|force[- ]push|reset --hard)\b/i,
};

function stripNoise(text) {
  return String(text).replace(/```[\s\S]*?```/g, ' ').replace(/https?:\/\/\S+/g, ' ');
}

const PATH_RE = /(?:^|[\s"'`(])((?:\.{0,2}\/)?(?:[\w@.-]+\/)+[\w@.-]*|(?:\.{0,2}\/)?[\w@-][\w@.-]*\.[A-Za-z][A-Za-z0-9]{0,7})(?=$|[\s"'`),:;?!])/g;
const NOT_PATH = /^(?:e\.g|i\.e|etc|vs|a\.m|p\.m)\.?$/i;

// Windows-style paths (C:\proj\src\a.ts, src\util\format.ts) are converted to forward slashes first, but ONLY tokens
// that look like real paths (a drive letter, or 2+ segments ending in a file extension): a stray "\n" or "\t" in prose
// must never become a fake path.
const WIN_PATH = /(?:[A-Za-z]:)?(?:[\w@.-]+\\)+[\w@.-]+\.[A-Za-z][A-Za-z0-9]{0,7}\b|[A-Za-z]:\\(?:[\w@.-]+\\?)+/g;
const winToPosix = (text) => String(text).replace(WIN_PATH, (m) => m.replace(/^[A-Za-z]:/, '').replace(/\\/g, '/'));

function extractPaths(text) {
  const out = new Set();
  for (const m of winToPosix(stripNoise(text)).matchAll(PATH_RE)) {
    const p = m[1].replace(/[.,;:]+$/, '');
    if (!p || NOT_PATH.test(p) || /^\d+(?:\.\d+)+$/.test(p) || p === '/' || p.length > 200) continue;
    out.add(p);
  }
  return [...out];
}

/** @returns {{intent:'read'|'mutate'|'unknown', files:string[]|null, risk_topics:string[], description:string, followup:boolean, confidence:'high'|'low'}} */
function promptFacts(prompt) {
  const text = stripNoise(String(prompt || '')).trim();
  const words = text.split(/\s+/).filter(Boolean);
  const followup = words.length === 0 || FOLLOWUP.test(text) || (words.length <= 3 && !MUTATE.test(text) && !READ_START.test(text) && !/[/.\\]/.test(text));
  let intent = 'unknown';
  if (READ_START.test(text) || (/\?\s*$/.test(text) && !/^\s*(?:please\s+)?(?:fix|add|implement|build|create|make|write)\b/i.test(text))) intent = 'read';
  else if (MUTATE.test(text)) intent = 'mutate';
  const files = extractPaths(prompt);
  const risk_topics = Object.entries(TOPICS).filter(([, re]) => re.test(text)).map(([k]) => k);
  return {
    intent, files: files.length ? files : null, risk_topics, description: text.slice(0, 500), followup,
    confidence: intent !== 'unknown' && (files.length > 0 || intent === 'read') ? 'high' : 'low',
  };
}

module.exports = { promptFacts, extractPaths, TOPICS };
