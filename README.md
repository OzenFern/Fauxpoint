# Fauxpoint

A developer-focused HTTP mock API platform. Create mock endpoints via an
authenticated management API and call them through workspace-specific public
URLs:

```
GET https://api.fauxpoint.dev/m/my-workspace/users/123
```

API-first backend — no frontend in v1.0.

**Production:** [fauxpoint-production.up.railway.app](https://fauxpoint-production.up.railway.app/) · [OpenAPI](https://fauxpoint-production.up.railway.app/openapi)

## Stack

[![Bun](https://img.shields.io/badge/Bun-runtime-000000?logo=bun&logoColor=white)](https://bun.sh)
[![TypeScript](https://img.shields.io/badge/TypeScript-language-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Elysia](https://img.shields.io/badge/Elysia-v2-9900FF)](https://elysiajs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-database-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Drizzle ORM](https://img.shields.io/badge/Drizzle%20ORM-RC-0C6EF0)](https://orm.drizzle.team/)
[![Better Auth](https://img.shields.io/badge/Better%20Auth-auth-000000)](https://www.better-auth.com/)
[![Docker](https://img.shields.io/badge/Docker-containers-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![Railway](https://img.shields.io/badge/Railway-deployed-0B0D0E)](https://railway.com/)

Bun · TypeScript · Elysia · PostgreSQL · Drizzle ORM · Better Auth · Bun Test

## Getting started

```bash
bun install
cp .env.example .env   # fill in values
docker compose up -d postgres   # local Postgres on POSTGRES_PORT (default 5433)
bun run db:migrate
bun run dev
```

Or run the whole stack in Docker (postgres + migrations + app):

```bash
docker compose up -d --build   # app on http://localhost:${APP_PORT:-3000}
```

Server runs on http://localhost:3000 — interactive API docs at `/openapi`.

### Get an API key and create a workspace (~30 seconds)

The fastest path is the WebStorm/IntelliJ HTTP client file
[`requests/getting-started.http`](requests/getting-started.http): open it,
select the `local` environment, fill in your credentials in
`http-client.private.env.json`, and run the requests top to bottom — it signs
you up, creates an API key, and exercises the workspace endpoints.

Prefer curl? The short version:

```bash
# 1. Sign up (sets a session cookie)
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"You","username":"you","email":"you@example.com","password":"yourpassword"}'

# 2. Create an API key — the "key" field is shown only once
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"my-first-key"}'

# 3. Call the management API with the key
curl -X POST http://localhost:3000/api/v1/workspaces \
  -H "content-type: application/json" \
  -H "x-api-key: fp_live_..." \
  -d '{"name":"My API","slug":"my-api"}'
```

## Documentation

Full docs live in [`docs/`](docs/) (mirrored to the
[GitHub wiki](https://github.com/OzenFern/Fauxpoint/wiki)):

- [Quickstart](docs/Quickstart.md)
- [Authentication](docs/Authentication.md) — sessions, API keys, runtime credentials, common failures
- [API Reference](docs/API-Reference.md) — OpenAPI spec (`openapi.json`)
- [Mocks](docs/Mocks.md) — mock routes, response headers, and limits
- [Runtime](docs/Runtime.md) — runtime URLs, matching, and access modes
- [Logs](docs/Logs.md) — runtime request history
- [Errors](docs/Errors.md) — error codes and envelope
- [Self-Hosting](docs/Self-Hosting.md) — configuration and deployment

Runnable request collections for the HTTP client are in [`requests/`](requests/).

## Commands

```bash
bun test          # run tests
bun run verify    # fmt check + lint + typecheck
bun run openapi   # regenerate openapi.json from the running dev server
```
