# RogueLens backend: TrueForge + Groq relay, MCP server and API in one container (the web app runs on Vercel).
# They talk over loopback, so TrueForge's SSRF allowlist (127.0.0.1/localhost) still holds and no private network is needed.
# Only the API (port 4000) is exposed.
FROM node:24-bookworm-slim

ENV CI=true
RUN corepack enable
WORKDIR /app

# start-trueforge.mjs runs `npx -y @truefoundry/trueforge@0.188.0`; install it into npx's cache now so the
# container does not download it on every start.
RUN npm exec -y --package=@truefoundry/trueforge@0.188.0 -- node -e 0

COPY . .
RUN pnpm install --frozen-lockfile

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    API_BASE_URL=http://127.0.0.1:4000 \
    MCP_SERVER_URL=http://127.0.0.1:4100/mcp \
    TRUEFORGE_BASE_URL=http://127.0.0.1:8790
EXPOSE 4000

# Apply migrations (idempotent), then run the three services with restart-on-exit. Seeding stays manual.
CMD ["sh", "-c", "pnpm db:migrate && exec node scripts/demo.mjs --no-web"]
