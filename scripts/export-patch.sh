#!/usr/bin/env bash
# Regenerates patches/ and integrations/ from an Orca checkout that carries the Cursor SDK changes.
# usage: scripts/export-patch.sh <orca-checkout> [upstream-tag]
#   <upstream-tag> is the release the checkout was based on; defaults to patches/BASE.
# Committed, staged, unstaged and new files are all picked up; the checkout's own index is left alone.
set -euo pipefail

overlay="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
orca="$(cd "${1:?usage: export-patch.sh <orca-checkout> [upstream-tag]}" && pwd)"
base="${2:-$(tr -d '[:space:]' < "$overlay/patches/BASE")}"
locale=src/renderer/src/i18n/locales/en.json

cd "$orca"
if ! git rev-parse --verify --quiet "refs/tags/$base^{commit}" > /dev/null; then
  git fetch --quiet --depth 1 https://github.com/stablyai/orca.git "+refs/tags/$base:refs/tags/$base"
fi

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
export GIT_INDEX_FILE="$scratch/index"
git read-tree "$base"
git add -A
git diff --cached --binary --full-index "$base" -- . \
  ':(exclude)integrations/cursor-sdk' ':(exclude).github' ":(exclude)$locale" \
  > "$overlay/patches/orca-cursor-sdk.patch"
unset GIT_INDEX_FILE

git show "$base:$locale" > "$scratch/base-en.json"
node "$overlay/scripts/i18n-fragment.mjs" extract "$scratch/base-en.json" "$locale" "$overlay/patches/i18n-en.json"

mkdir -p "$overlay/integrations/cursor-sdk"
rsync -a --delete --exclude node_modules integrations/cursor-sdk/ "$overlay/integrations/cursor-sdk/"
printf '%s\n' "$base" > "$overlay/patches/BASE"

echo "exported against $base: $(grep -c '^diff --git' "$overlay/patches/orca-cursor-sdk.patch") files in the patch"
