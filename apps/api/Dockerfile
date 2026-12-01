# Build context: repository root. Explicit COPY keeps .env out of the image.
FROM oven/bun:1.3.14 AS dependencies
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/api/package.json ./apps/api/package.json
RUN bunx --bun pnpm@9.0.0 install --filter api... --prod --frozen-lockfile --ignore-scripts

# Link import tools (used only when LINK_IMPORT=1): pinned yt-dlp standalone
# binary (bundles its own Python and the yt-dlp-ejs challenge solver), deno as
# the JS runtime for YouTube's challenges, ffmpeg for container fixups, and the
# bgutil PO-token provider plugin (inactive unless YTDLP_POT_URL is set).
FROM denoland/deno:bin-2.9.8 AS deno

FROM debian:bookworm-slim AS tools
ARG TARGETARCH
ARG YTDLP_VERSION=2026.11.23
ARG YTDLP_SHA256_AMD64=249ddb058234276bc449b9cd9492aad9f133bda5923c61a9e39983ae114ef17d
ARG YTDLP_SHA256_ARM64=fb847a2e4a9ddc8cf5fcfb4bb7f42ba8969ecf72068def0278074f9d300bd13c
ARG BGUTIL_VERSION=2.0.2
ARG BGUTIL_SHA256=a26b980bf6d8e8400d8f21445daa4d8381bf6183d20f0be309391f86b31e27ef
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*
RUN set -eu; \
  case "${TARGETARCH:-amd64}" in \
    amd64) asset=yt-dlp_linux; sum="$YTDLP_SHA256_AMD64" ;; \
    arm64) asset=yt-dlp_linux_aarch64; sum="$YTDLP_SHA256_ARM64" ;; \
    *) echo "unsupported arch ${TARGETARCH}" >&2; exit 1 ;; \
  esac; \
  curl -fsSL -o /yt-dlp "https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/${asset}"; \
  echo "${sum}  /yt-dlp" | sha256sum -c -; \
  chmod 755 /yt-dlp; \
  curl -fsSL -o /bgutil.zip "https://github.com/Brainicism/bgutil-ytdlp-pot-provider/releases/download/${BGUTIL_VERSION}/bgutil-ytdlp-pot-provider.zip"; \
  echo "${BGUTIL_SHA256}  /bgutil.zip" | sha256sum -c -

FROM oven/bun:1.3.14
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=deno /deno /usr/local/bin/deno
COPY --from=tools /yt-dlp /usr/local/bin/yt-dlp
# yt-dlp loads zipped plugins from /etc/yt-dlp-plugins/<name>/.
COPY --from=tools /bgutil.zip /etc/yt-dlp-plugins/bgutil-ytdlp-pot-provider.zip
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/packages ./packages
COPY --from=dependencies /app/apps/api/node_modules ./apps/api/node_modules
COPY apps/api/package.json ./apps/api/package.json
COPY apps/api/src ./apps/api/src
COPY apps/api/drizzle ./apps/api/drizzle
WORKDIR /app/apps/api
USER bun
# deno caches compiled challenge code here; yt-dlp writes its own temp files to /tmp.
ENV DENO_DIR=/tmp/deno
EXPOSE 4100
CMD ["bun", "src/index.ts"]
