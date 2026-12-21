# Fauxpoint

A developer-focused HTTP mock API platform. Create mock endpoints via an authenticated management API and call them through workspace-specific public URLs:

```
GET https://api.fauxpoint.dev/m/my-workspace/users/123
```

API-first backend — no frontend in v1.0.

## Stack

Bun · TypeScript · Elysia · PostgreSQL · Drizzle ORM · Better Auth · Bun Test

## Getting started

```bash
bun install
docker compose up -d
bun run dev
```

Server runs on http://localhost:3000 — OpenAPI docs at `/openapi`.

## Quickstart: get an API key

Copy-paste this whole block to go from zero to an authenticated management-API request:

```bash
# 1. Sign up (or use sign-in/email below if you already have an account)
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"You","username":"you","email":"you@example.com","password":"yourpassword"}'

# 2. Create an API key — the -b flag sends the session cookie from step 1.
#    The "key" field in the response is shown ONCE; save it somewhere safe.
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"my-first-key"}'

# 3. Call the management API with the key
curl http://localhost:3000/api/v1/workspaces \
  -H "x-api-key: fp_live_..."
```

`-c cookies.txt` saves the session cookie; `-b cookies.txt` sends it back. If you already have an account, replace step 1 with:

```bash
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-in/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"email":"you@example.com","password":"yourpassword"}'
```

### Common failures

| Symptom                                                           | Cause                                                                            | Fix                                                                                                |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `403 {"code":"MISSING_OR_NULL_ORIGIN"}` on any `/api/auth/*` POST | Missing `Origin` header                                                          | Add `-H "origin: http://localhost:3000"` (must match `BETTER_AUTH_URL`)                            |
| `401` on `api-key/create`                                         | No session cookie, expired session, or you sent an API key instead of the cookie | Re-run sign-in and keep `-c/-b cookies.txt`; key management requires a **session**, not an API key |
| `400` on `api-key/create`                                         | Malformed request body                                                           | Check the JSON body                                                                                |
| `404` on `/api/v1/api-keys/...`                                   | That route doesn't exist — removed in Phase 4                                    | Use `/api/auth/api-key/*` endpoints instead                                                        |
| `429` on sign-in                                                  | Rate limit: 3 attempts per 10 seconds                                            | Wait ~10s and retry                                                                                |
| `429` on `/api/v1/*`                                              | Per-key limit: 30 req/min                                                        | Wait for the window to reset or create another key                                                 |
| `401` on `/api/v1/*` with a session cookie                        | Management API accepts API keys only — cookies are rejected                      | Send `x-api-key: fp_live_...` instead of the cookie                                                |
| Swagger UI at `/openapi` can't authenticate                       | Auth endpoints need a session cookie; Swagger UI doesn't send one automatically  | Use curl or a REST client with cookie support for the auth steps                                   |

The `key` value in the create response is returned **once** — list/get/update/delete never expose it again.

## Commands

```bash
bun test          # run tests
bun run verify    # fmt check + lint + typecheck
```

## API guide

Fauxpoint has two API surfaces:

- **Auth API** (`/api/auth/*`, Better Auth) — sign-up, sign-in, sessions, and API-key management. Uses session cookies.
- **Management API** (`/api/v1/*`, Fauxpoint) — workspaces (and later mocks/logs). Authenticated with an API key via the `x-api-key` header.

State-changing auth endpoints require an `Origin` header matching `BETTER_AUTH_URL` (Better Auth's CSRF check). All examples assume `http://localhost:3000`.

### 1. Sign up

```bash
curl -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{
    "name": "Ada Lovelace",
    "email": "ada@example.com",
    "password": "correct-horse-battery",
    "username": "ada"
  }'
```

Returns `200` with the user object and sets a `better-auth.session_token` cookie. `username` is optional. Emails are normalized to lowercase; duplicates (case-insensitive) are rejected. Rate limit: 3 sign-ups per minute per IP.

### 2. Sign in

```bash
# Email + password
curl -X POST http://localhost:3000/api/auth/sign-in/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{ "email": "ada@example.com", "password": "correct-horse-battery" }'

# Or username + password
curl -X POST http://localhost:3000/api/auth/sign-in/username \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{ "username": "ada", "password": "correct-horse-battery" }'
```

Returns `200` and sets the session cookie. Check the session any time with `GET /api/auth/get-session` (send the cookie). Rate limit: 3 attempts per 10 seconds, including failures.

### 3. Create an API key

API keys are managed through Better Auth's endpoints using your **session cookie** (not an API key):

```bash
curl -X POST http://localhost:3000/api/auth/api-key/create \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -H "cookie: better-auth.session_token=<session-token>" \
  -d '{ "name": "my-cli" }'
```

Response includes the full secret **once**:

```json
{
  "id": "...",
  "name": "my-cli",
  "key": "fp_live_...",
  "prefix": "fp_live_",
  "expiresAt": "..."
}
```

Keys use the `fp_live_` prefix, expire after 90 days, and are rate-limited to 30 requests/minute each. Store the `key` value — it is never returned again.

Other key endpoints (all session-authenticated):

| Method | Endpoint                           | Purpose                                     |
| ------ | ---------------------------------- | ------------------------------------------- |
| `GET`  | `/api/auth/api-key/list`           | List your keys (no secrets)                 |
| `GET`  | `/api/auth/api-key/get?id=<keyId>` | Key metadata                                |
| `POST` | `/api/auth/api-key/update`         | Rename: `{ "keyId": "...", "name": "new" }` |
| `POST` | `/api/auth/api-key/delete`         | Revoke: `{ "keyId": "..." }`                |

All `POST` calls to `/api/auth/*` need the `Origin` header (see the quickstart).

### 4. Manage workspaces

All `/api/v1` endpoints authenticate **only** with `x-api-key: fp_live_...`. Session cookies are rejected with `401` — they are valid solely on `/api/auth/*` endpoints (sign-in and key management).

```bash
API=http://localhost:3000/api/v1
KEY="fp_live_..."

# Create a workspace (defaults to accessMode "private")
curl -X POST $API/workspaces \
  -H "content-type: application/json" \
  -H "x-api-key: $KEY" \
  -d '{ "name": "My API", "slug": "my-api", "accessMode": "private" }'

# List your workspaces
curl $API/workspaces -H "x-api-key: $KEY"

# Get / update / delete one workspace
curl $API/workspaces/<workspace-id> -H "x-api-key: $KEY"
curl -X PATCH $API/workspaces/<workspace-id> \
  -H "content-type: application/json" \
  -H "x-api-key: $KEY" \
  -d '{ "name": "Renamed", "accessMode": "public" }'
curl -X DELETE $API/workspaces/<workspace-id> -H "x-api-key: $KEY"   # 204
```

Field rules:

- `slug` — 3–48 chars, lowercase letters/digits/hyphens (`my-api`). Globally unique; used as the runtime URL identifier in a later phase.
- `name` — 1–80 chars.
- `accessMode` — `"private"` (default) or `"public"`. Runtime enforcement arrives with the runtime engine.

Workspace responses look like:

```json
{
  "id": "...",
  "name": "My API",
  "slug": "my-api",
  "accessMode": "private",
  "hasRuntimeCredential": false,
  "createdAt": "...",
  "updatedAt": "..."
}
```

You can only ever see your own workspaces — another user's workspace ID returns `404`.

### 5. Runtime credentials

Private workspaces will require a runtime credential (separate from API keys) once the runtime engine ships. You can already issue/rotate one:

```bash
curl -X POST $API/workspaces/<workspace-id>/runtime-credentials \
  -H "x-api-key: $KEY"
# → 201 { "credential": "fp_rt_..." }
```

The `fp_rt_...` secret is returned **only in this response**; only its hash is stored. Calling again rotates the credential. `hasRuntimeCredential` in workspace responses tells you whether one exists.

### Error format

Management API errors use a consistent envelope:

```json
{ "error": { "code": "workspace_slug_conflict", "message": "..." } }
```

| Status | Code                      | Meaning                                                       |
| ------ | ------------------------- | ------------------------------------------------------------- |
| 400    | `invalid_request`         | Malformed request body                                        |
| 401    | `unauthorized`            | Missing, invalid, disabled, or expired API key on `/api/v1/*` |
| 404    | `not_found`               | Unknown route                                                 |
| 404    | `workspace_not_found`     | Workspace missing or owned by someone else                    |
| 409    | `workspace_slug_conflict` | Slug already taken                                            |
| 422    | `validation_error`        | Request failed schema validation                              |
| 429    | `rate_limited`            | Per-key API limit exceeded (30 req/min)                       |
| 500    | `internal_server_error`   | Unexpected failure                                            |

`/api/auth/*` endpoints are Better Auth's own and return its error shapes, not this envelope. A valid session cookie sent to `/api/v1/*` is rejected with `401 unauthorized` — the management API accepts API keys only.

### What's next

Mock endpoint management (`/api/v1/workspaces/:id/mocks`) and the runtime engine (`/m/:workspaceSlug/*`) are planned in ROADMAP phases 6–7 — runtime URLs are not live yet.
