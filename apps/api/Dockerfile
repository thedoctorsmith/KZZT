# ===================================================
# Stage 1: Build (TypeScript Compilation)
# ===================================================
FROM node:22-alpine AS builder

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.25.0 --activate

# Copy the monorepo configuration files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy the source code
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Compilation TypeScript
RUN pnpm --filter @kzzt/shared build && pnpm --filter @kzzt/api build

# ===================================================
# Stage 2: Production Runner
# ===================================================
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

RUN corepack enable && corepack prepare pnpm@11.25.0 --activate

# No interpreter: users' code never runs on the server (only in their browser)
RUN apk add --no-cache dumb-init

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

# Install production dependencies only
RUN pnpm install --prod --frozen-lockfile

# Copy the compiled builds from the builder
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY apps/api/drizzle ./apps/api/drizzle

# Create the uploads folder with the right permissions
RUN mkdir -p /app/apps/api/uploads && chown -R node:node /app

USER node

EXPOSE 4000

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "apps/api/dist/index.js"]
