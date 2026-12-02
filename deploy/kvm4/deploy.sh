#!/usr/bin/env bash
# Deploy Timbrel Studio (SPA + API + Postgres) to kvm4.
#   deploy/kvm4/deploy.sh          # code only
#   deploy/kvm4/deploy.sh --env    # also refresh secrets from Infisical (shadowclips project, prod, /timbrel)
#   deploy/kvm4/deploy.sh --web    # also build and deploy the landing page (apps/web, Cloudflare)
# Caddy serves /srv/timbrel-studio and proxies /api to 127.0.0.1:4100 (site block in /etc/caddy/Caddyfile).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HOST=kvm4
RELEASE="timbrel@$(git -C "$ROOT" rev-parse --short HEAD)$(git -C "$ROOT" diff --quiet HEAD -- apps packages || echo -dirty)"

# Public build-time keys for the SPA and landing (PostHog project key, Sentry
# DSN): they ship in the browser bundle, so they're not secrets, but they live
# in Infisical with the rest. Missing keys just leave analytics off.
secret() {
  (cd ~/shadowclips && PATH=/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin \
    infisical secrets get "$1" --env=prod --path=/timbrel --plain --silent 2>/dev/null) || true
}
POSTHOG_KEY="$(secret POSTHOG_KEY)"
POSTHOG_HOST="$(secret POSTHOG_HOST)"
SENTRY_DSN_WEB="$(secret SENTRY_DSN_WEB)"

ssh "$HOST" 'mkdir -p /opt/timbrel /srv/timbrel-studio'

if [[ " $* " == *" --env "* ]]; then
  (cd ~/shadowclips && infisical export --env=prod --path=/timbrel --silent --format=dotenv) |
    ssh "$HOST" 'umask 077 && cat > /opt/timbrel/deploy/kvm4/.env'
fi

# The API image only needs the workspace manifests, packages/ and apps/api.
rsync -az --delete --prune-empty-dirs \
  --exclude node_modules --exclude '.env' --exclude 'test-output.txt' --exclude dist --exclude '.turbo' \
  --include 'package.json' --include 'pnpm-lock.yaml' --include 'pnpm-workspace.yaml' \
  --include 'packages/***' --include 'apps/' --include 'apps/*/' --include 'apps/*/package.json' \
  --include 'apps/api/***' --include 'deploy/***' --exclude '*' \
  "$ROOT/" "$HOST:/opt/timbrel/"
ssh "$HOST" "cd /opt/timbrel/deploy/kvm4 && RELEASE=$RELEASE docker compose -p timbrel up -d --build"

(cd "$ROOT/apps/studio" && env -u VITE_MOCK \
  VITE_POSTHOG_KEY="$POSTHOG_KEY" VITE_POSTHOG_HOST="$POSTHOG_HOST" \
  VITE_SENTRY_DSN="$SENTRY_DSN_WEB" VITE_RELEASE="$RELEASE" pnpm build)
rsync -az --delete "$ROOT/apps/studio/dist/" "$HOST:/srv/timbrel-studio/"
ssh "$HOST" 'chmod -R a+rX /srv/timbrel-studio'

curl -fsS -o /dev/null https://studio.timbrel.samz.in/ && echo "SPA ok"
code=$(curl -s -o /dev/null -w '%{http_code}' https://studio.timbrel.samz.in/api/me)
[[ "$code" == 401 ]] && echo "API ok" || { echo "API returned $code"; exit 1; }

if [[ " $* " == *" --web "* ]]; then
  (cd "$ROOT/apps/web" && PUBLIC_POSTHOG_KEY="$POSTHOG_KEY" PUBLIC_POSTHOG_HOST="$POSTHOG_HOST" \
    PUBLIC_SENTRY_DSN="$SENTRY_DSN_WEB" PUBLIC_RELEASE="$RELEASE" pnpm run deploy)
  curl -fsS -o /dev/null https://timbrel.samz.in/ && echo "Landing ok"
fi
