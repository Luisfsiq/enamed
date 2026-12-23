FROM node:24-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma/schema.prisma prisma/schema.prisma
RUN npm ci --include=dev --no-audit --no-fund && npm run generate && npm prune --omit=dev --no-audit --no-fund && node -e "require('@prisma/client')"

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production AUTH_MODE=supabase
COPY --from=build /app/node_modules ./node_modules
COPY dist ./dist
COPY prod-ca-2021.crt start.cjs ./
USER node
CMD ["node", "start.cjs"]
