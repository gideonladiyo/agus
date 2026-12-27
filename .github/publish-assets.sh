#!/usr/bin/env bash
# Simpan outputs/<nama> ke branch assets-<nama> sebagai satu commit,
# supaya ukuran repo tidak membengkak tiap render.
set -euo pipefail

name="$1"
cd "outputs/$name"
test -s manifest.json

git init -q -b "assets-$name"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A
git commit -q -m "Update $name assets"
git push -q --force \
  "https://x-access-token:${GITHUB_TOKEN}@github.com/${GITHUB_REPOSITORY}.git" \
  "assets-$name"
