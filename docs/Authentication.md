# Authentication

Fauxpoint uses three distinct credentials. Do not mix them up:

| Credential         | Prefix     | Used for                                | Issued by                       |
| ------------------ | ---------- | --------------------------------------- | ------------------------------- |
| Session cookie     | —          | `/api/auth/*` endpoints (sign-in, keys) | Better Auth sign-up/sign-in     |
| API key            | `fp_live_` | `/api/v1/*` management API              | `POST /api/auth/api-key/create` |
| Runtime credential | `fp_rt_`   | Runtime mock URLs (`/m/*`)              | `POST .../runtime-credentials`  |

Rules that matter:

- `/api/v1/*` accepts **only** `x-api-key`. A valid session cookie sent there
  gets `401`.
- `/api/auth/api-key/*` accepts **only** a session cookie. An API key sent
  there gets `401`.
- API keys never mint sessions, and their secrets are shown **once**, at
  creation.
- Runtime credentials are per-workspace, separate from API keys, and their
  secrets are shown only when issued or rotated. They are sent on runtime
  requests as the `x-runtime-key` header — see [Runtime](Runtime.md).

## How it works underneath (raw HTTP)

All `/api/auth/*` POSTs require an `Origin` header matching `BETTER_AUTH_URL`
(Better Auth's CSRF check). Examples assume `http://localhost:3000`.

### 1. Sign up

```bash
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{
    "name": "Ada Lovelace",
    "email": "ada@example.com",
    "password": "correct-horse-battery",
    "username": "ada"
  }'
```

Returns `200` with the user object and sets a `better-auth.session_token`
cookie. `username` is optional. Emails are normalized to lowercase;
duplicates (case-insensitive) are rejected. Sign-up also signs you in.
Rate limit: 3 sign-ups per minute per IP.

Example response:

```http
HTTP/1.1 200 OK
set-cookie: better-auth.session_token=AbCdEf123.<signature>; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax
content-type: application/json
```

```json
{
  "token": "AbCdEf123",
  "user": {
    "id": "psNK6SWxDIHcP7wxgDtqxSOJTaJzxGln",
    "name": "Ada Lovelace",
    "email": "ada@example.com",
    "emailVerified": false,
    "image": null,
    "username": "ada",
    "displayUsername": "ada",
    "createdAt": "2026-12-21T14:03:14.897Z",
    "updatedAt": "2026-12-21T14:03:14.897Z"
  }
}
```

Two token-like values appear here, and they are related but different:

- `token` in the body is the **raw session token**.
- The `better-auth.session_token` **cookie** carries that same token plus an
  HMAC signature (`<token>.<signature>`), URL-encoded. The signature is what
  Better Auth verifies — send the full cookie value back verbatim (e.g. via
  `curl -c/-b` or the HTTP client files in `requests/`).

`name` is the display name; `username` is the unique sign-in handle used by
`/sign-in/username`. They are independent fields.

### 2. Sign in

```bash
# Email + password
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-in/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{ "email": "ada@example.com", "password": "correct-horse-battery" }'

# Or username + password
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-in/username \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{ "username": "ada", "password": "correct-horse-battery" }'
```

Returns `200` with the same shape as sign-up — `token`, `user`, and the
`better-auth.session_token` cookie — plus `redirect`/`url` fields when a
`callbackURL` is supplied. Check the session any time with
`GET /api/auth/get-session` (send the cookie). Rate limit: 3 attempts per 10
seconds, including failures.

### 3. Create an API key

Key management uses your **session cookie**, not an API key:

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{ "name": "my-cli" }'
```

Response includes the full secret **once** — this is the only time `key`
ever appears in full:

```json
{
  "id": "s5jVIeaYD8bGDvESc2uCEuyjiVfKQTPL",
  "name": "my-cli",
  "prefix": "fp_live_",
  "key": "fp_live_DNOEXxviGTBOyOzUukkOPN...zcziMlmbfO",
  "start": "fp_liv",
  "referenceId": "PHsBrWzm7kz3IIXhq5VWzgZt3nON6k2K",
  "configId": "default",
  "enabled": true,
  "expiresAt": "2027-03-21T19:28:34.252Z",
  "createdAt": "2026-12-21T19:28:34.252Z",
  "updatedAt": "2026-12-21T19:28:34.252Z",
  "permissions": {},
  "rateLimitEnabled": true,
  "rateLimitTimeWindow": 60000,
  "rateLimitMax": 30,
  "requestCount": 0,
  "refillInterval": null,
  "refillAmount": null,
  "lastRefillAt": null,
  "remaining": null,
  "lastRequest": null,
  "metadata": null
}
```

The `key` value is what you send as `x-api-key` on `/api/v1/*` requests. List,
get, update, and delete responses never include it again — if you lose it,
delete the key and create a new one.

Keys use the `fp_live_` prefix, expire after 90 days, and are rate-limited to
30 requests/minute each. Store the `key` value — it is never returned again.

Other key endpoints (all session-authenticated):

| Method | Endpoint                           | Purpose                                     |
| ------ | ---------------------------------- | ------------------------------------------- |
| `GET`  | `/api/auth/api-key/list`           | List your keys (no secrets)                 |
| `GET`  | `/api/auth/api-key/get?id=<keyId>` | Key metadata                                |
| `POST` | `/api/auth/api-key/update`         | Rename: `{ "keyId": "...", "name": "new" }` |
| `POST` | `/api/auth/api-key/delete`         | Revoke: `{ "keyId": "..." }`                |

All `POST` calls to `/api/auth/*` need the `Origin` header.

### 4. Call the management API

```bash
curl http://localhost:3000/api/v1/workspaces \
  -H "x-api-key: fp_live_..."
```

### 5. Runtime credentials

Private workspaces require a runtime credential on runtime requests
(`x-runtime-key` header). You can issue/rotate one:

```bash
curl -X POST http://localhost:3000/api/v1/workspaces/<workspace-id>/runtime-credentials \
  -H "x-api-key: fp_live_..."
# → 201 { "credential": "fp_rt_..." }
```

The `fp_rt_...` secret is returned **only in this response**; only its hash is
stored. Calling again rotates the credential. `hasRuntimeCredential` in
workspace responses tells you whether one exists. Send the secret as
`x-runtime-key` on `GET /m/<slug>/...` requests — never as `x-api-key`, and
management API keys are not accepted as runtime credentials.

## Common failures

| Symptom                                                           | Cause                                                                            | Fix                                                                                                |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `403 {"code":"MISSING_OR_NULL_ORIGIN"}` on any `/api/auth/*` POST | Missing `Origin` header                                                          | Add `-H "origin: http://localhost:3000"` (must match `BETTER_AUTH_URL`)                            |
| `401` on `api-key/create`                                         | No session cookie, expired session, or you sent an API key instead of the cookie | Re-run sign-in and keep `-c/-b cookies.txt`; key management requires a **session**, not an API key |
| `400` on `api-key/create`                                         | Malformed request body                                                           | Check the JSON body                                                                                |
| `429` on sign-in                                                  | Rate limit: 3 attempts per 10 seconds                                            | Wait ~10s and retry                                                                                |
| `429` on `/api/v1/*`                                              | Per-key limit: 30 req/min                                                        | Wait for the window to reset or create another key                                                 |
| `401` on `/api/v1/*` with a session cookie                        | Management API accepts API keys only — cookies are rejected                      | Send `x-api-key: fp_live_...` instead of the cookie                                                |
| Interactive docs at `/openapi` can't authenticate                 | Auth endpoints need a session cookie; the docs UI doesn't send one automatically | Use curl or a REST client with cookie support for the auth steps                                   |
