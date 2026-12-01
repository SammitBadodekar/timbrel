#!/usr/bin/env bash
# Deploy Timbrel Studio (SPA + API + Postgres) to kvm4.
#   deploy/kvm4/deploy.sh          # code only
#   deploy/kvm4/deploy.sh --env    # also refresh secrets from Infisical (shadowclips project, prod, /timbrel)
# Caddy serves /srv/timbrel-studio and proxies /api to 127.0.0.1:4100 (site block in /etc/caddy/Caddyfile).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HOST=kvm4

ssh "$HOST" 'mkdir -p /opt/timbrel /srv/timbrel-studio'

if [[ "${1:-}" == "--env" ]]; then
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
ssh "$HOST" 'cd /opt/timbrel/deploy/kvm4 && docker compose -p timbrel up -d --build'

(cd "$ROOT/apps/studio" && env -u VITE_MOCK pnpm build)
rsync -az --delete "$ROOT/apps/studio/dist/" "$HOST:/srv/timbrel-studio/"
ssh "$HOST" 'chmod -R a+rX /srv/timbrel-studio'

curl -fsS -o /dev/null https://studio.timbrel.samz.in/ && echo "SPA ok"
code=$(curl -s -o /dev/null -w '%{http_code}' https://studio.timbrel.samz.in/api/me)
[[ "$code" == 401 ]] && echo "API ok" || { echo "API returned $code"; exit 1; }
