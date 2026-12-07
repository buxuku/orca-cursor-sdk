#!/usr/bin/env bash
# Turns a clean checkout of an upstream Orca release into the Cursor SDK build tree.
# usage: scripts/apply-overlay.sh <orca-checkout>
# On a conflict the remaining steps still run, so the tree can be fixed by hand and re-exported.
set -euo pipefail

overlay="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
orca="$(cd "${1:?usage: apply-overlay.sh <orca-checkout>}" && pwd)"
base="$(tr -d '[:space:]' < "$overlay/patches/BASE")"

cd "$orca"
# A three-way apply needs the blobs the patch was made against, not just the release being built.
if ! git rev-parse --verify --quiet "refs/tags/$base^{commit}" > /dev/null; then
  git fetch --quiet --depth 1 https://github.com/stablyai/orca.git "+refs/tags/$base:refs/tags/$base"
fi

status=0
if ! git apply --3way --whitespace=nowarn "$overlay/patches/orca-cursor-sdk.patch"; then
  status=1
  echo "::error::patches/orca-cursor-sdk.patch no longer applies cleanly (made against $base). Re-export it against the new release; see README."
  git diff --name-only --diff-filter=U | sed 's/^/conflict: /'
fi

node "$overlay/scripts/i18n-fragment.mjs" merge src/renderer/src/i18n/locales/en.json "$overlay/patches/i18n-en.json"

mkdir -p integrations
rsync -a --delete --exclude node_modules "$overlay/integrations/cursor-sdk/" integrations/cursor-sdk/

exit "$status"
