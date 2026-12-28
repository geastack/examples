#!/usr/bin/env bash
set -euo pipefail
files=$(vitest list --filesOnly)
test -n "$files"
while IFS= read -r file; do
  vitest run "$file"
done <<< "$files"
