#!/usr/bin/env bash
# AD-12: the public repository holds code only — no vault, no PDF.
# Fails when a `.pdf`, or a `.md` outside `fixtures/` and `README.md`, is tracked
# or about to be (untracked files not ignored by git count too).
# Usage: scripts/check-private-data.sh [repository directory, default: the current one]
set -euo pipefail

cd "${1:-.}"
git rev-parse --is-inside-work-tree >/dev/null
# -z: raw names, never quoted (git quotes names with accents otherwise).
found=$(git ls-files -z --cached --others --exclude-standard \
  | tr '\0' '\n' \
  | grep -Ei '\.(md|pdf)$' \
  | grep -Ev '^(README\.md|fixtures/.*\.md)$' || true)

if [ -n "$found" ]; then
  echo "::error::Fichiers interdits dans le dépôt public (AD-12) :"
  echo "$found"
  exit 1
fi
echo "Aucune donnée privée : ni .pdf, ni .md hors de fixtures/ et README.md."
