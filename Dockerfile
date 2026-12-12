# RogueLens backend: TrueForge + Groq relay, MCP server and API in one container (the web app runs on Vercel).
# They talk over loopback, so TrueForge's SSRF allowlist (127.0.0.1/localhost) still holds and no private network is needed.
# Only the API (port 4000) is exposed.
FROM node:24-bookworm-slim

ENV CI=true
RUN corepack enable
WORKDIR /app

# Installed globally and started directly (TRUEFORGE_BIN): no download on start, and no npx wrapper process.
RUN npm install -g @truefoundry/trueforge@0.188.0

COPY . .
RUN pnpm install --frozen-lockfile

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    API_BASE_URL=http://127.0.0.1:4000 \
    MCP_SERVER_URL=http://127.0.0.1:4100/mcp \
    TRUEFORGE_BASE_URL=http://127.0.0.1:8790 \
    TRUEFORGE_BIN=trueforge \
    NODE_OPTIONS=--max-old-space-size=160
EXPOSE 4000

# Apply migrations (idempotent), then run the backend as two processes so it fits 512 MB (scripts/backend.mjs).
# Seeding stays manual. NODE_OPTIONS caps each process's heap so they collect garbage before the host's limit.
CMD ["sh", "-c", "pnpm db:migrate && exec node --import tsx scripts/backend.mjs"]
