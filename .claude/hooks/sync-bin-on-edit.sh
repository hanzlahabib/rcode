#!/usr/bin/env bash
# .claude/hooks/sync-bin-on-edit.sh — triggered by PostToolUse hook on Edit/Write.
#
# When an Edit/Write touches orva/bin/**, sync the source to .orva/bin/ so
# the runtime copy that workflows invoke stays current. Closes #470.
# When an Edit/Write touches orva/data/**, sync to .orva/data/ so the
# intent-table and any future data files stay current on dogfood sessions. (#952)
#
# Receives the tool's JSON payload on stdin. Extracts the file path from
# `tool_input.file_path` and acts only if it's under orva/bin/ or orva/data/.

set -e

input="$(cat)"
file_path="$(printf '%s' "$input" | grep -oE '"file_path"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*"file_path"[[:space:]]*:[[:space:]]*"([^"]*)".*/\1/')"

case "$file_path" in
  */orva/bin/*)
    REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null)"
    [ -n "$REPO_ROOT" ] || exit 0
    [ -d "$REPO_ROOT/.orva/bin" ] || exit 0
    cp -r "$REPO_ROOT/orva/bin/." "$REPO_ROOT/.orva/bin/"
    echo "[sync-bin] orva/bin/ → .orva/bin/ (after edit to $file_path)" >&2
    ;;
  */orva/data/*)
    REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null)"
    [ -n "$REPO_ROOT" ] || exit 0
    mkdir -p "$REPO_ROOT/.orva/data"
    cp -r "$REPO_ROOT/orva/data/." "$REPO_ROOT/.orva/data/"
    echo "[sync-data] orva/data/ → .orva/data/ (after edit to $file_path)" >&2
    ;;
esac

exit 0
