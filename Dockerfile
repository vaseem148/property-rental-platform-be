# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
RUN npm install -g pnpm@11.3.0
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && pnpm prune --prod

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=4000 \
    UPLOADS_DIR=/app/uploads \
    PGLITE_DATA_DIR=/app/.pglite-data
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
# SQL migrations are applied on startup.
COPY --from=build --chown=node:node /app/drizzle ./drizzle
RUN mkdir -p uploads .pglite-data && chown node:node uploads .pglite-data
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1
CMD ["node", "dist/main"]
