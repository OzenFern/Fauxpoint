# Self-Hosting

## Requirements

- [Bun](https://bun.sh)
- PostgreSQL (local via `docker compose up -d`, or any reachable instance)

## Configuration

Copy `.env.example` to `.env` and fill in the values:

| Variable                 | Required | Purpose                                                                   |
| ------------------------ | -------- | ------------------------------------------------------------------------- |
| `POSTGRES_URL`           | yes      | PostgreSQL connection string                                              |
| `BETTER_AUTH_SECRET`     | yes      | Session-signing secret — `openssl rand -base64 32`                        |
| `BETTER_AUTH_URL`        | yes      | Public base URL; must match the `Origin` header on auth POSTs             |
| `PORT` / `HOSTNAME`      | no       | Listen address (defaults `3000` / `0.0.0.0`)                              |
| `TRUSTED_ORIGINS`        | no       | Extra browser origins allowed on `/api/auth/*` (comma-separated)          |
| `IP_ADDRESS_HEADERS`     | no       | Header carrying the client IP for rate limits (default `x-forwarded-for`) |
| `TRUSTED_PROXIES`        | no       | Proxy IPs/CIDRs allowed to set that header                                |
| `BASE_URL`               | no       | Base URL used by `bun run openapi` (defaults to `http://localhost:3000`)  |
| `RUNTIME_RATE_LIMIT_MAX` | no       | Max `/m/*` requests per minute per workspace + client IP (default 300)    |

Never commit `.env` or real credentials.

## Run

```bash
bun install
docker compose up -d   # local Postgres on POSTGRES_PORT (default 5433)
bun run db:migrate     # apply Drizzle migrations
bun run dev            # development (bun --watch)
# or
bun run build && bun run start   # production
```

Interactive API docs: `http://localhost:3000/openapi`. The committed spec can
be regenerated with `bun run openapi` (see [API Reference](API-Reference.md)).

## Database migrations

Schema is managed with Drizzle. Generate after schema changes, inspect the SQL,
then apply:

```bash
bun run db:generate
bun run db:migrate
```

Better Auth owns its tables (`user`, `session`, `account`, `apikey`, ...);
regenerate them through Better Auth's schema workflow rather than editing by
hand.

## Git hooks

`bun install` sets `core.hooksPath` to `.githooks` (via the `prepare` script):

- `pre-commit` — formats staged files, lints them type-aware, and typechecks.
- `pre-push` — runs `bun run openapi`, `bun run verify`, and `bun test` in
  parallel and aborts the push on any failure. Note that `bun run openapi`
  fetches the spec from a **running** server, so `bun run dev` must be up (or
  `BASE_URL` pointing at one) or the hook fails.

## Logging & shutdown

- Structured logs go to `logs/fauxpoint.log` (gitignored); the console gets
  human-readable output on a TTY.
- `SIGINT`/`SIGTERM`/`SIGBREAK` drain the server, close the DB pool, and flush
  logs. Note: `bun --watch` on Windows hard-exits before async cleanup
  finishes — run `bun run start` for full graceful shutdown there.
