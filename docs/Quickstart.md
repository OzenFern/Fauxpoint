# Quickstart

## 1. Install and run

You need [Bun](https://bun.sh) and Docker (for PostgreSQL).

```bash
bun install
docker compose up -d
bun run dev
```

The server listens on `http://localhost:3000`. Interactive API docs are at
`http://localhost:3000/openapi`.

## 2. Get an API key

Management API requests authenticate with an API key (`x-api-key` header), and
keys are created with a session cookie — so the flow is: sign up → create a key
→ use the key. The full walkthrough is in
[Authentication](Authentication.md); the short version:

**Option A — WebStorm / IntelliJ HTTP client (recommended).** Open
[`requests/getting-started.http`](../requests/getting-started.http), select the
`local` environment, fill in `email`/`password`/`username` in
`http-client.private.env.json`, and run the requests top to bottom. The script
captures the session cookie and API key automatically.

**Option B — curl:**

```bash
# Sign up (sets a session cookie)
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"You","username":"you","email":"you@example.com","password":"yourpassword"}'

# Create an API key — "key" in the response is shown only once
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"my-first-key"}'
```

Save the `key` value (`fp_live_...`).

## 3. Create a workspace

```bash
curl -X POST http://localhost:3000/api/v1/workspaces \
  -H "content-type: application/json" \
  -H "x-api-key: fp_live_..." \
  -d '{"name":"My API","slug":"my-api","accessMode":"private"}'
```

```json
{
  "id": "3fa85f64-...",
  "name": "My API",
  "slug": "my-api",
  "accessMode": "private",
  "hasRuntimeCredential": false,
  "createdAt": "...",
  "updatedAt": "..."
}
```

List, get, update, delete, and issue runtime credentials with the endpoints in
[API Reference](API-Reference.md) — or keep going in
[`requests/getting-started.http`](../requests/getting-started.http).

## 4. Create a mock

```bash
curl -X POST "http://localhost:3000/api/v1/workspaces/$WORKSPACE_ID/mocks" \
  -H "content-type: application/json" \
  -H "x-api-key: fp_live_..." \
  -d '{
    "method": "GET",
    "path": "/users/:userId",
    "statusCode": 200,
    "headers": { "Content-Type": "application/json" },
    "body": { "id": "user_123", "name": "Ada" }
  }'
```

The full field rules, path syntax, and header policy are documented in
[Mocks](Mocks.md).

## 5. Call the runtime URL

Every workspace is reachable at `/m/<slug>`. For a `public` workspace no
credential is needed:

```bash
curl http://localhost:3000/m/my-api/users/42
```

For a `private` workspace (the default), issue a runtime credential and send
it as `x-runtime-key`:

```bash
curl -X POST "http://localhost:3000/api/v1/workspaces/$WORKSPACE_ID/runtime-credentials" \
  -H "x-api-key: fp_live_..."
# → { "credential": "fp_rt_..." }  (shown only once)

curl http://localhost:3000/m/my-api/users/42 \
  -H "x-runtime-key: fp_rt_..."
```

Matching rules, access modes, and runtime errors are documented in
[Runtime](Runtime.md).

## Next

- [Authentication](Authentication.md) — key lifecycle, rate limits, failure modes.
- [Errors](Errors.md) — what each status code means.
- [`requests/errors.http`](../requests/errors.http) — expected-failure cases
  (duplicate slug, foreign workspace, bad/missing key, invalid body).
