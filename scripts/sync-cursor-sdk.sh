#!/usr/bin/env bash
# Apply only the source changes since the last sync, preserving the overlay's upstream adaptations.
set -euo pipefail
cd "$(dirname "$0")/.."
previous="$(cat patches/CURSOR_SDK)"
next="${1:?usage: sync-cursor-sdk.sh <tested-cursor-sdk-sha>}"
[[ "$next" =~ ^[0-9a-f]{40}$ && "$previous" =~ ^[0-9a-f]{40}$ ]] || exit 1
if [ "$previous" = "$next" ]; then exit 0; fi
if ! git cat-file -e "$next^{commit}" 2>/dev/null; then
  git fetch --no-tags origin "$next"
fi
if ! git merge-base --is-ancestor "$previous" "$next"; then
  echo '::error::The cursor-sdk history changed. Reconcile the overlay and patches/CURSOR_SDK manually.'
  exit 1
fi

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
paths=(integrations/cursor-sdk src mobile/src config)
git diff --binary --full-index --no-renames "$previous" "$next" -- "${paths[@]}" > "$scratch/sdk.patch"
if [ ! -s "$scratch/sdk.patch" ]; then exit 0; fi

if git diff --quiet "$previous" "$next" -- src mobile/src config; then
  git apply --3way --index "$scratch/sdk.patch"
else
  base="$(cat patches/BASE)"
  orca="$scratch/orca"
  git clone --quiet --depth 1 --branch "$base" https://github.com/stablyai/orca.git "$orca"
  scripts/apply-overlay.sh "$orca"
  git -C "$orca" add -A
  # Three-way merge also needs the original blobs from the source branch.
  GIT_ALTERNATE_OBJECT_DIRECTORIES="$(git rev-parse --absolute-git-dir)/objects" \
    git -C "$orca" apply --3way --index "$scratch/sdk.patch"
  scripts/export-patch.sh "$orca" "$base"
fi
printf '%s\n' "$next" > patches/CURSOR_SDK
