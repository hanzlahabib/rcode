#!/usr/bin/env bash
# Installs the packed tarball, not the source tree, so a file missing from package.json "files" is caught.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

(cd "$root" && npm pack --silent --pack-destination "$work" >/dev/null)
tar -xzf "$work"/*.tgz -C "$work"
mkdir "$work/home" "$work/project"
cd "$work/project"

orva() { HOME="$work/home" node "$work/package/cli/index.js" "$@"; }
orva install --ide claude,codex
orva doctor
orva uninstall
[ -z "$(find "$work/home" -type f)" ] || { echo "uninstall left files behind" >&2; exit 1; }
echo "packed install, doctor and uninstall: ok"
