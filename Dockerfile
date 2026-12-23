# syntax=docker/dockerfile:1

# Dependencies (full install: build needs devDependencies, and the migrate
# target runs `bun run db:migrate`).
FROM oven/bun:1.5 AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts

# Production bundle: dist/index.js via scripts/build.ts (Bun.build + AOT).
# The AOT plugin imports src/index.ts during the build, so placeholder env
# vars keep module evaluation (db client, Better Auth) from failing.
FROM deps AS build
COPY . .
RUN POSTGRES_URL="postgresql://fauxpoint:fauxpoint@localhost:5432/fauxpoint" \
    BETTER_AUTH_SECRET="fauxpoint-build-placeholder-secret-32chars" \
    BETTER_AUTH_URL="http://localhost:3000" \
    bun run build

# Migration runner — needs the full dependency set for drizzle-kit.
FROM deps AS migrate
COPY . .
ENV NODE_ENV=production

# Runtime: bundled output + production dependencies only.
FROM oven/bun:1.5 AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME="::"
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts
COPY --from=build /app/dist ./dist
COPY drizzle.config.ts ./
COPY drizzle ./drizzle
COPY src/libs/db/schema ./src/libs/db/schema
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:'+(process.env.PORT??'3000')+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "dist/index.js"]
