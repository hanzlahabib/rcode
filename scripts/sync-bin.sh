#!/usr/bin/env bash
# scripts/sync-bin.sh — sync orva/bin/ → .orva/bin/ for self-development.
#
# .orva/bin/ is gitignored and normally seeded by `orva install`. When
# developing orva itself, edits to orva/bin/ (the source) don't auto-
# propagate to .orva/bin/ (the runtime copy that workflows call), so changes
# silently don't take effect. Run this after editing anything under orva/bin/.
#
# Detected automatically by scripts/dogfood-check.sh — if drift exists, that
# gate fails until you run this.

set -e
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

if [ ! -d .orva/bin ]; then
  echo "✗ .orva/bin/ doesn't exist — run orva install first."
  exit 1
fi

cp -r orva/bin/. .orva/bin/
echo "✓ Synced orva/bin/ → .orva/bin/"
