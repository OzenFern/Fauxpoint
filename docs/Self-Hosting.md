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
| `PORT` / `HOSTNAME`      | no       | Listen address (defaults `3000` / `::`)                                   |
| `APP_PORT`               | no       | Host port the app container publishes (compose only, default `3000`)      |
| `TRUSTED_ORIGINS`        | no       | Extra browser origins allowed on `/api/auth/*` (comma-separated)          |
| `IP_ADDRESS_HEADERS`     | no       | Header carrying the client IP for rate limits (default `x-forwarded-for`) |
| `TRUSTED_PROXIES`        | no       | Proxy IPs/CIDRs allowed to set that header                                |
| `BASE_URL`               | no       | Base URL used by `bun run openapi` (defaults to `http://localhost:3000`)  |
| `RUNTIME_RATE_LIMIT_MAX` | no       | Max `/m/*` requests per minute per workspace + client IP (default 300)    |
| `MAX_REQUEST_BODY_SIZE`  | no       | Max request body in bytes on all routes (default `1048576` = 1 MiB)       |
| `LOG_FILE`               | no       | Log file path (default `./logs/fauxpoint.log`)                            |
| `LOG_REQUESTS`           | no       | Set `0` to disable the per-request access log                             |

The Docker runtime image sets `HOSTNAME=::`; `compose.yaml` overrides it to
`0.0.0.0` for local port publishing.

On startup, Fauxpoint validates the required variables and the format of
optional tuning values. Missing or invalid configuration exits before the
server starts listening and reports variable names only — never values.

Never commit `.env` or real credentials.

## Run

### Development (Bun on the host)

```bash
bun install
cp .env.example .env   # fill in values
docker compose up -d postgres   # local Postgres on POSTGRES_PORT (default 5433)
bun run db:migrate     # apply Drizzle migrations
bun run dev            # development (bun --watch)
```

### Production (Docker Compose)

`compose.yaml` ships three services: `postgres`, `migrate` (applies Drizzle
migrations once, then exits), and `app` (the production Bun image built by the
multi-stage `Dockerfile`). `app` waits for `migrate` to succeed, so a single
command runs the whole stack:

```bash
docker compose up -d --build
```

The app listens on `${APP_PORT:-3000}` on the host and `3000` in the container.
Set `BETTER_AUTH_URL` in `.env` to the public URL clients will use. Migrations
run automatically on every `up`; to apply schema changes, add the migration,
rebuild (`--build`), and restart.

Interactive API docs: `http://localhost:3000/openapi`. The committed spec can
be regenerated with `bun run openapi` (see [API Reference](API-Reference.md)).

## Railway deployment

Railway builds the final `runtime` stage of the root `Dockerfile`. No
`railway.json`/start-command override is required: the image listens on
`$PORT` and binds `::` by default.

### Service variables

Set these on the Fauxpoint service, not on the Postgres service:

```env
POSTGRES_URL=${{Postgres.DATABASE_URL}}
BETTER_AUTH_SECRET=<openssl rand -base64 32>
BETTER_AUTH_URL=https://your-app.up.railway.app
```

Replace `Postgres` with the actual Railway Postgres service name. Use the
private `DATABASE_URL` reference so the app reaches Postgres over Railway's
private network; do not use `DATABASE_PUBLIC_URL` for the app. If you use a
custom domain, set `BETTER_AUTH_URL` to that exact public origin.

`HOSTNAME` does not need to be set — the runtime image defaults it to `::`.
Railway injects `PORT`; leave it alone. `NODE_ENV=production` is already set
by the image.

### Migrations

Set the service **Pre-deploy command** to:

```bash
bun run db:migrate
```

The runtime image contains `drizzle-kit`, `drizzle.config.ts`, the schema
files referenced by that config, and the SQL/snapshot files under `drizzle/`.
The command runs once per deployment before the new version receives traffic;
if it fails, Railway keeps the previous deployment active.

### HTTPS and proxying

Railway's edge terminates TLS and proxies HTTP to the container, so Fauxpoint
does not need its own reverse proxy or certificate handling. Keep
`BETTER_AUTH_URL` on the public `https://` origin because Better Auth checks
`Origin` on auth POSTs. `TRUSTED_ORIGINS` is only needed for additional
browser origins; server-to-server clients do not need CORS configuration.

The app reads client IPs from `x-forwarded-for` by default for rate limits.
Set `TRUSTED_PROXIES` only if your deployment has a specific proxy IP/CIDR
list that should be allowed to provide that header.

### Health checks and monitoring

Use the built-in health endpoints for Railway/monitoring checks:

- `GET /health/live` — process liveness only; safe for liveness probes.
- `GET /health/ready` — includes a PostgreSQL `SELECT 1`; returns `503` when
  the database is unreachable, so prefer it for readiness/external monitors.

For production, set `LOG_LEVEL=info` unless you need debug detail. Railway
captures stdout/stderr for logs and metrics; the pino-roll files under
`logs/` are primarily for local/Docker deployments and are not a substitute
for Railway's log retention. Point an external monitor at `/health/ready` if
you want alerting independent of Railway.

### Backups and recovery

Enable backups on the Railway **Postgres** service from its **Backups** tab:

- Volume backup schedules (daily/weekly/monthly) for routine restore.
- Point-in-time recovery (PITR) for restoring to a timestamp before a bad
  migration or accidental data change.

For an offsite or portable copy, create a logical dump from a machine that
can reach the database (for example through Railway's public TCP proxy or a
one-off Railway service):

```bash
pg_dump "$POSTGRES_URL" --format=custom --file="fauxpoint-$(date +%F).dump"
```

Restore into a fresh database with:

```bash
pg_restore --clean --if-exists --dbname="$POSTGRES_URL" "fauxpoint-YYYY-MM-DD.dump"
```

Prefer restoring into a new service first, verifying the data, then cutting
over. Never test a restore against the only production copy.

### Production smoke test

After each deploy, run read-only smoke checks against the public URL:

```bash
BASE_URL=https://your-app.up.railway.app

curl -fsS "$BASE_URL/health/live"
curl -fsS "$BASE_URL/health/ready"
curl -fsS "$BASE_URL/openapi/json" -o /dev/null

# Management API requires an API key.
curl -sS -o /dev/null -w '%{http_code}\n' "$BASE_URL/api/v1/workspaces"   # expect 401

# Unknown runtime workspace.
curl -sS "$BASE_URL/m/definitely-not-a-workspace/users"                  # expect 404 workspace_not_found
```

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

## Performance tests (k6)

TypeScript k6 scripts live in `tests/k6/` and run against a **local** instance
only — never point them at a deployed environment. Each script creates its own
workspace + mocks in `setup()` and deletes the workspace (cascading mocks and
logs) in `teardown()`.

### 1. Start Postgres

The k6 runner starts its own throwaway Fauxpoint server for each run (see
step 4), so you only need the database up:

```bash
cp .env.example .env   # fill in values
docker compose up -d postgres
bun run db:migrate
```

Prefer to test against your own running server (`bun run dev` or
`docker compose up -d --build`)? Set `BASE_URL` in `.env.k6` — see step 4.

### 2. Install k6

Install the k6 CLI
([install guide](https://grafana.com/docs/k6/latest/set-up/install-k6/)), or
skip this step and use the Docker variant in step 5.

### 3. Create a management API key

Every script needs an `API_KEY` (`fp_live_...`) for `/api/v1/*`
setup/teardown calls. Management API keys are created with a session cookie,
so the flow is: sign up → create a key → export the key. The full walkthrough
is in [Quickstart](Quickstart.md#get-an-api-key); the short curl version:

```bash
# Sign up — stores the session cookie in cookies.txt
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"k6","username":"k6local","email":"k6@example.com","password":"k6-local-password"}'

# Create an API key — the "key" field is shown only in this response
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"k6-local"}'
```

Copy the `key` value (`fp_live_...`). It is a secret — do not commit it or
paste it into issues. For local runs, save it in `.env.k6` (copy
`.env.k6.example` — the file is gitignored):

```bash
API_KEY=fp_live_...
# optional: SOAK_DURATION=20m, BASE_URL=http://localhost:3000 (use your own server)
```

### 4. Run a script

Easiest: `bun run k6` reads `.env.k6` and prompts you to pick a profile
(`bun run k6 smoke` skips the prompt).

By default the runner starts a throwaway Fauxpoint server on an ephemeral
local port (override with `K6_PORT`), with a per-profile
`RUNTIME_RATE_LIMIT_MAX`, waits
for `/health/ready`, runs `k6 run tests/k6/<name>.ts` against it, and shuts
the server down afterwards. No `bun run dev` needed — just Postgres — and the
test server produces no log output or log files:

```bash
# interactive picker
bun run k6

# or run a profile directly
bun run k6 smoke
```

To debug a run, enable logging in `.env.k6` — `LOG_LEVEL` accepts the usual
pino levels (`trace`, `debug`, `info`, `warn`, `error`, `fatal`, `silent`):

```bash
# .env.k6
LOG_LEVEL=debug
LOG_REQUESTS=0   # optional: skip the per-request access log
# LOG_FILE=./logs/k6.log   # optional: default already keeps tests out of
                          # logs/fauxpoint.*.log
```

With logging on, entries land in `logs/k6.*.log` — the main
`logs/fauxpoint.*.log` files stay clean. Server stdout is always discarded,
so you won't see log lines in the terminal; check the file instead.

To use your own running server instead, set `BASE_URL` in `.env.k6` (or
`K6_BASE_URL` in the shell); the runner then skips the managed server and you
are responsible for `RUNTIME_RATE_LIMIT_MAX` (see below). Its request logs go
to your normal log files — set `LOG_REQUESTS=0` in `.env` to quiet them.

You can also invoke k6 yourself:

```bash
# bash / Git Bash / WSL — inline env vars
BASE_URL=http://localhost:3000 API_KEY=fp_live_... k6 run tests/k6/smoke.ts

# or pass them as k6 flags (also works from PowerShell)
k6 run -e BASE_URL=http://localhost:3000 -e API_KEY=fp_live_... tests/k6/smoke.ts
```

| Script      | Profile                                      | Env vars                               |
| ----------- | -------------------------------------------- | -------------------------------------- |
| `smoke.ts`  | 1 VU / 30s — health + auth + mock lifecycle  | `BASE_URL`, `API_KEY`                  |
| `load.ts`   | ramp to 20 VUs, hold 5m, mostly `/m/*` calls | `BASE_URL`, `API_KEY`                  |
| `stress.ts` | steps 20 → 50 → 100 → 200 VUs                | `BASE_URL`, `API_KEY`                  |
| `spike.ts`  | 5 → 100 → 5 VUs                              | `BASE_URL`, `API_KEY`                  |
| `soak.ts`   | 10 VUs, `SOAK_DURATION` (default `20m`)      | `BASE_URL`, `API_KEY`, `SOAK_DURATION` |

- `API_KEY` is required — `setup()` fails fast without it. The k6 scripts read
  `BASE_URL` (default `http://localhost:3000`) and `SOAK_DURATION` (default
  `20m`); the runner sets `BASE_URL` for you.
- Management API keys allow **30 req/min** — the scripts keep API calls to
  setup/teardown only.
- Runtime URLs allow **300 req/min per workspace + IP** by default; the
  load/stress/spike/soak profiles exceed that almost immediately. The managed
  test server gets a per-profile `RUNTIME_RATE_LIMIT_MAX` automatically; in
  external-server mode raise it in `.env` for test runs (a test-only setting —
  do not change production defaults), or you'll see `429` `rate_limited`
  failures.
- Intentional 4xx responses (auth probes, not-found checks) are declared via
  `expectStatuses` so they don't count as failures.

### 5. Docker alternative

```bash
docker run --rm -i --network host \
  -v "$PWD/tests/k6:/scripts" \
  -e BASE_URL -e API_KEY \
  grafana/k6:2.4.0 run /scripts/smoke.ts
```

`-e API_KEY` forwards the variable from your shell — export it first
(`export API_KEY=fp_live_...`) or pass `-e API_KEY=fp_live_...` explicitly.

CI runs only `smoke.ts` on pull requests and pushes to `main` (see
`.github/workflows/ci.yml`, step `Run k6 smoke test`).

## Logging & shutdown

- Structured logs go to `logs/fauxpoint.*.log` (gitignored), rotated by
  `pino-roll` at 10 MB keeping the 3 newest files; the console gets
  human-readable output on a TTY. In Docker the `logs_data` volume persists
  them at `/app/logs` — inspect with `docker compose exec app ls /app/logs`.
- `SIGINT`/`SIGTERM`/`SIGBREAK` drain the server, close the DB pool, and flush
  logs. Note: `bun --watch` on Windows hard-exits before async cleanup
  finishes — run `bun run start` for full graceful shutdown there.
