# Multi-stage build. Targets:
#   development  hot-reload dev server (source mounted by compose)
#   migrator     runs Sequelize CLI migrations, then seeders, then exits
#   production   minimal runtime image (default)
#
#   docker build -t sanatan-teertham-api .
#   docker build --target migrator -t sanatan-teertham-migrator .

ARG NODE_VERSION=24-alpine

# ---- base: shared settings ---------------------------------------------------
FROM node:${NODE_VERSION} AS base
WORKDIR /app
ENV npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false

# ---- deps: all dependencies (dev included) for building and tooling ----------
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

# ---- development -------------------------------------------------------------
FROM deps AS development
ENV NODE_ENV=development
COPY . .
EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# ---- build: compile TypeScript ----------------------------------------------
FROM deps AS build
COPY . .
RUN npm run build

# ---- prod-deps: runtime dependencies only ------------------------------------
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

# ---- migrator: one-off schema migrations (needs sequelize-cli) ----------------
FROM base AS migrator
ENV NODE_ENV=production
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json .sequelizerc ./
COPY --chown=node:node src/database ./src/database
USER node
# Reference data (roles, permissions, catalogues) is required; applied seeders are
# tracked in sequelize_seeds, so re-running only applies new ones.
CMD ["sh", "-c", "npm run migration:run && npm run seed:run"]

# ---- production ---------------------------------------------------------------
FROM base AS production
ENV NODE_ENV=production \
    PORT=3000
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
# Run as the unprivileged "node" user that ships with the official image.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/'+(process.env.API_PREFIX||'api')+'/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Exec form: node is PID 1 and receives SIGTERM for graceful shutdown.
CMD ["node", "dist/main.js"]
