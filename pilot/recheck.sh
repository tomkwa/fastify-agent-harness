#!/usr/bin/env bash
# Run only against the bundled disposable pilot. No GitHub or external model calls.
set -euo pipefail
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
cd -- "$(dirname -- "$0")"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git clone -q --no-local -b feature/price-preview "$PWD/price-preview.bundle" "$tmp/candidate"
cd "$tmp/candidate"
base=$(git rev-parse origin/main)
git merge-base --is-ancestor "$base" HEAD
git worktree add -q --detach "$tmp/policy" "$base"
FACTORY_HEAD_REF=feature/price-preview node "$tmp/policy/tools/delivery/cli.mjs" ci price-preview "$base"
pnpm install --frozen-lockfile "$@"
pnpm verify
pnpm card POST /orders/quote
printf '%s\n' 'Local PR and verification passed. Chat decisions in this exercise were simulated.'
