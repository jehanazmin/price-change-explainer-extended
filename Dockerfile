# PR-1: production image. Node.js 22 LTS. Multi-stage: build with dev dependencies, run with runtime ones only.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts && npm rebuild better-sqlite3 @node-rs/argon2
COPY . .
RUN npx nuxi prepare && npm run build && npm prune --omit=dev --ignore-scripts

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=3000 NUXT_DB_PATH=/data/app.sqlite NUXT_PROMPT_DIR=/app/prompts BACKUP_DIR=/backups
WORKDIR /app
COPY --from=build /app/.output ./.output
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY server/lib ./server/lib
COPY scripts ./scripts
COPY prompts ./prompts
RUN mkdir -p /data /backups && chown -R node:node /data /backups
USER node
EXPOSE 3000
VOLUME ["/data", "/backups"]
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# exec form: node gets SIGTERM directly and shuts down cleanly (PR-2)
CMD ["node", ".output/server/index.mjs"]
