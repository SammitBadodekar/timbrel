#!/usr/bin/env bash
# Deploy cloud/modal_app.py to several Modal workspaces (one per profile).
#
#   cloud/deploy-pool.sh profile-a profile-b profile-c
#
# Each profile must already have the `timbrel-r2` and `timbrel-callback`
# secrets (same R2 bucket and CALLBACK_SECRET everywhere) and a usage limit
# set in its Modal billing settings. The API's MODAL_BACKENDS lists every
# workspace's web_api URL with that workspace's proxy token.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "$#" -eq 0 ]; then
  echo "usage: $0 <modal-profile> [<modal-profile> ...]" >&2
  exit 2
fi

for profile in "$@"; do
  echo "== $profile"
  secrets=$(MODAL_PROFILE="$profile" modal secret list 2>/dev/null || true)
  missing=0
  for name in timbrel-r2 timbrel-callback; do
    if ! grep -q "$name" <<<"$secrets"; then
      echo "   missing secret $name in $profile; create it before deploying" >&2
      missing=1
    fi
  done
  if [ "$missing" -eq 1 ]; then
    continue
  fi
  MODAL_PROFILE="$profile" modal deploy cloud/modal_app.py 2>&1 | grep -E "web_api|Created|App deployed|Error" || true
done
