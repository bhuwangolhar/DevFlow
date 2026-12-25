# Build from the repository root:  docker build -f apps/api/Dockerfile .

FROM node:26.15.1-slim AS base
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json

FROM base AS build
RUN npm ci
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @devflow/api

FROM base AS prod-deps
RUN npm ci --omit=dev -w @devflow/api

FROM node:26.15.1-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json

USER node
WORKDIR /app/apps/api
EXPOSE 3000
# Exec form so node is PID 1 and receives SIGTERM directly (npm would not forward it).
CMD ["node", "--enable-source-maps", "dist/main.js"]