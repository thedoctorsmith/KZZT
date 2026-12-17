# ===================================================
# Stage 1: Build (Vite Production Bundle)
# ===================================================
FROM node:22-alpine AS builder

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.25.0 --activate

# Copy the configuration files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/web/package.json ./apps/web/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy the source code
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

# Build arguments for the production API URL
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
# Interface language when the browser asks for an unsupported one (en or fr)
ARG VITE_DEFAULT_LOCALE="en"
ENV VITE_DEFAULT_LOCALE=${VITE_DEFAULT_LOCALE}

# Compilation
RUN pnpm --filter @kzzt/shared build && pnpm --filter @kzzt/web build

# ===================================================
# Stage 2: Serveur Web Statique Nginx Alpine
# ===================================================
FROM nginx:alpine AS runner

COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
