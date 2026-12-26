# orva/brain — The orva Context Layer

This directory is populated on install (and on every `/orva-update`) by `orva-tools brain pull`. Its job is simple: pull orva's institutional knowledge — PR/commit/issue standards, architecture decisions, internal guides — into every orva user's project so their AI assistant already knows how orva builds.

## Structure

```
orva/brain/
├── sources.yaml           # upstream repo configuration (see below)
├── orva-github/          # PR/commit/issue standards from the orva GitHub org
├── orva-docs/            # architecture, guides, playbooks from the orva docs repo
└── best-practices/        # in-repo best practices, pulled from orva/skills/_shared/
```

## Sources

Content is pulled from three kinds of source:

1. **External orva repos** — GitHub org + docs repo. URLs are placeholders until M5 / issue #162 lands with the real addresses. Once filled, `brain pull` uses `git` sparse-checkout to fetch only the paths listed in `sources.yaml`.
2. **Self** — the special `repo: self` entry points back at this repo, so in-tree best-practices land under `orva/brain/best-practices/` on every install.
3. **Cached** — fetched content is cached locally with a short TTL (configurable per source, default 6h). `brain pull` respects the cache; pass `--fresh` to force a re-clone.

## Update policy

- Local edits to any file under `orva/brain/` are **overwritten** on every `/orva-update`. orva treats the upstream sources as the single source of truth. If the orva standard needs to change, the change happens upstream — then every orva user benefits.
- Per-invocation: `node .orva/bin/orva-tools.cjs brain pull`.
- Per project: runs automatically as part of `npx orva install`.

## Privacy

If any source is private, `brain pull` uses the user's `gh auth` token (set `defaults.private: true` in `sources.yaml`). If `gh auth status` fails, the pull skips that source with a clear message instead of hanging.

## Status — v2.0

- `sources.yaml` is scaffolded with placeholder URLs.
- `brain pull` subcommand is wired in `orva/bin/orva-tools.cjs`.
- Real URLs arrive with issue #162 (M5).
- Live MCP replacement lands in v3.0 (issue #163 / design doc at `docs/adr/mcp-design.md`).
