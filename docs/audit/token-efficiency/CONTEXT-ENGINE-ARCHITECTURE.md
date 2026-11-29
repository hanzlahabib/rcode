# Context engine architecture (PROPOSED design; nothing here exists yet)

Date 2026-11-27. Status: design only. Every capability below is labelled **EXISTS** (verified in the repo), **PROPOSED**, or **GATED** (built only if a measured threshold is crossed). No saving is claimed: there is no baseline for exploration cost (the measured tool-output and memory numbers are in `TOOL-OUTPUT-AUDIT.md` and `TOKEN-EFFICIENCY-AUDIT.md`).

## 1. Problem, from the evidence
- Agents discover code by reading: executors are told to list `.claude/skills/` and read each SKILL.md (unbounded, `execute-waves.md:229-242`); mapper agents do their own inventory (LAT-23); reviewer, verifier and falsifier each re-read the same files (read amplification, LAT-05/06).
- Ambient context is chosen by project state, not by the user's task: memory ranking terms come from the active phase, git branch and the last 5 commits' filenames (`memory-select.cjs:108-133`), so a typo task still receives the project distillate (TOK-02). One large distillate starves other memory (10,944 B cut at 1,500 tokens; MEM-04). Stale distillates are injected with only a warning (MEM-05).
- No provenance: injected excerpts carry a file path but no line range, hash, or reason.

## 2. Goals and non-goals
Goals: deterministic, offline, incremental, provenance-bearing retrieval; bounded output; failure never blocks work (fallback to plain `rg`); same code path serves hooks, workflows and agents.
Non-goals (now): semantic search, cross-repo search, a daemon, a database server. Never exposes secrets: honors `.gitignore`, hard denylist (`.env*`, `*.pem`, `id_rsa*`, `credentials*`, `*.key`) never indexed or returned.

## 3. Layers

### 3.1 Inventory (EXISTS in part, PROPOSED completion)
- Source of truth for tracked files: `git ls-files -s -z` (mode, blob oid, path). EXISTS as a git capability; `rcode-tools find-files` (`rcode-tools.cjs:3986`) exists but is a finder, not an index.
- Untracked-but-not-ignored: `git ls-files --others --exclude-standard`.
- Per-file record: `{path, oid_or_sha1, size, lang, is_binary, generated}`; `generated` from path patterns and header markers (dist/, node_modules/, lockfiles) so ranking can demote them.

### 3.2 Symbols (PROPOSED, optional tools)
Strategy, in order of preference, first available wins, each optional:
1. `ctags` (universal-ctags `--output-format=json`) if on PATH.
2. tree-sitter via an optional, user-installed CLI (`tree-sitter tags`) if present. Not a dependency of rcode.
3. Built-in regex extractors for JS/TS/Python/Go/Rust declarations (function/class/export lines) as the zero-dependency floor.
Output per symbol: `{path, name, kind, line, oid}`. Imports/exports captured with the same extractors to give a cheap file graph (who imports X).
GATED: replacing regex with tree-sitter by default only if measured symbol-recall on the fixture repos is below an agreed threshold.

### 3.3 Retrieval (PROPOSED)
`rcode-tools context query "<text>" [--paths a,b] [--budget N] [--json]` runs, in this order, all deterministic:
1. Literal/regex via `rg --json` (ripgrep, optional; fall back to `git grep -n`, then a Node line scan with a file-size cap).
2. Path/name match on the inventory.
3. Symbol match on the symbol index.
4. Git signals: files touched in the last M commits, in the current diff, in the active SPRINT `files_modified`.
5. Memory Bank chunks (section 6).
Scoring: a small linear combination (BM25-lite over identifier tokens in names and symbols, plus the existing recency/keyword/path weights from `scoreFile`); weights live in one config block, no learned model. Output is capped by `--budget` using the same chars/4 estimator (`cli/lib/token-estimate.cjs` on origin/main).

### 3.4 Provenance (required on every hit)
```
{ "path": "rcode/bin/lib/memory-select.cjs", "lines": [186, 250],
  "oid": "<git blob oid at index time>", "source": "rg|symbol|path|git|memory",
  "reason": "symbol selectMemoryChunks matches query token 'memory'",
  "score": 7.4, "excerpt": "...", "stale": false }
```
`oid` lets a consumer detect that the file changed since indexing; `stale: true` is returned (never hidden) when the working-tree blob differs. Consumers must treat excerpts as data, not instructions (see MEM-09: no trust fence exists today).

## 4. Storage and incrementality
- Plain files under `.rcode/index/` (gitignored): `files.jsonl`, `symbols.jsonl`, `meta.json` (`{schema_version, built_at, head, ignored_rules_hash, tool_versions}`). JSONL is diffable, greppable, streamable and needs no dependency. EXISTS: JSON/JSONL conventions in rcode state and telemetry; PROPOSED: this directory.
- Incremental update by content hash: compare the new `git ls-files -s` to `files.jsonl`; re-extract symbols only for changed oids; unstaged edits are detected with a stat-then-hash pass over `git diff --name-only`. Cost is proportional to changed files. Rebuild from scratch is always safe (idempotent, no hand-edited data).
- Concurrency: write to a temp file then atomic rename (the same pattern state writers use, with its known limits, MEM-23); a lost update only costs a rebuild.
- SQLite: **GATED.** Adopt only if measured on fixture repos that (a) JSONL load plus query p95 exceeds 200 ms at the repo sizes users actually have, or (b) the index exceeds ~50k files or ~100 MB, or (c) a needed query (joins across symbol/import graph) is not tractable in memory. Node's built-in `node:sqlite` is a candidate; its availability on the supported Node range must be verified against `package.json` `engines` before any commitment (UNVERIFIED here). Until then, no database code.

## 5. Embeddings: default OFF
Reasons, each tied to rcode's constraints: (1) needs a model, network or heavyweight local runtime, which contradicts the installer's small dependency footprint and offline operation; (2) nondeterministic across versions, so a benchmark or a regression test cannot pin results; (3) the index goes stale on every edit and re-embedding costs real compute; (4) sends code to a provider unless a local model is used, a privacy decision the owner has not made; (5) lexical plus symbol retrieval has no measured recall gap yet, so embeddings would be solving an unmeasured problem. Opt-in path: `context.embeddings: off|local|provider` in `.rcode/config.yaml`, only after the benchmark (`BENCHMARK-RESULTS.md`) shows a retrieval-recall shortfall that lexical fixes cannot close; never enabled implicitly by any profile.

## 6. Integration with existing rcode components

| Component | Today | Change (PROPOSED) |
|---|---|---|
| `rcode/bin/lib/memory-select.cjs` (NOT `cli/lib/memory-bank.cjs`, see audit D1) | `selectMemoryChunks(cwd)`; terms from phase/branch/recent commits; whole-file head-truncation; skipped when no active phase (MEM-03) | export `tokenizeTerms`/`scoreFile` as shared scoring; accept `opts.query` (user prompt) so relevance follows the task; section-level chunks by heading with a per-file cap; demote a distillate whose `source-digest` mismatches `memory-digest` (MEM-05); allow injection with no active phase |
| `cli/lib/memory-bank.cjs` | fingerprint/staleness for `.rcode/context` (MEM-06) | unchanged; its `computeFingerprint` commit-distance idea can seed index invalidation |
| `rcode-hooks.cjs session-start` (`:1199-1240`) | one distillate, 3,200-char cap on main | for a classified L0 prompt inject nothing beyond the 1-line primer; otherwise `context pack` within the existing cap. Note session-start fires before the prompt, so per-prompt relevance belongs in `prompt-router` (UserPromptSubmit), which already runs per prompt at ~120 ms |
| `rcode-tools` (single 187 KB file + `bin/lib/*.cjs`) | subcommand dispatch at `:3861` area | new `context` subcommand family implemented in a new `bin/lib/context-index.cjs`, keeping `rcode-tools.cjs` from growing |
| Workflows | executors enumerate skills/files themselves | executor/planner prompts get `<context_pack>` produced by `context pack --plan <id>` (plan `files_modified` plus dependents plus tests) replacing "list and read" instructions |
| `state-projections.cjs` (origin/main) | `state brief` | `context pack` embeds the brief rather than the raw state (OPT-02) |
| Reviewer/verifier/falsifier | each re-reads | share one cached pack by `oid`, except the falsifier which must stay isolated from summaries (`execute-verify-phase-goal.md:75-85`); it may use the pack of source excerpts only |

## 7. Measurement gate (decide build vs not)
Build order: 3.1 inventory and retrieval via rg (S) before anything else; measure on the T2/T3/T10 tiers (`BENCHMARK-RESULTS.md`) whether exploration turns (Read/Grep/Glob calls before the first Edit) and tokens drop. Proceed to symbols only if exploration is still a measurable share of tokens; SQLite and embeddings only on the gates above.

## Failure modes and rules
- Index missing/corrupt: ignore it, fall back to `rg`/`git grep`, print one line, never block a workflow.
- Hit bytes capped; failures and security-relevant files are never filtered out by ranking (a file named in a failing test or a finding is always eligible).
- Retrieval output is context, not authority: it cannot satisfy a `<files_to_read>` mandatory read.

## Unknowns
- Typical repo sizes of rcode users; ripgrep/ctags availability on target machines.
- Whether PreToolUse/UserPromptSubmit hooks may add context cheaply enough for per-prompt retrieval (latency budget).
- `node:sqlite` stability on the supported Node range.
