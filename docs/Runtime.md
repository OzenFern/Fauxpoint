# Runtime mocking

The runtime engine serves the mock responses you configured through the
management API. It is **not** part of `/api/v1` and does not use management API
keys.

## Runtime URL

```http
ANY /m/:workspaceSlug/*
```

The workspace `slug` is the globally unique slug from the workspace resource.
Everything after `/m/<slug>/` is the mock-relative path.

```http
GET /m/my-api/users/42
GET /m/my-api/            # serves a mock defined with path "/"
GET /m/my-api             # same as above
```

- Only the URL path is matched — the query string is ignored.
- The path is normalized before matching: a leading slash is ensured,
  repeated slashes collapse (`/users//x` → `/users/x`), and a trailing slash
  is dropped — so `/users/` matches a mock defined as `/users`.
- Matching is scoped to the workspace: mocks in other workspaces are never
  considered.

## Access modes

| Workspace `accessMode` | Credential required | Behavior                                             |
| ---------------------- | ------------------- | ---------------------------------------------------- |
| `private` (default)    | Yes                 | `x-runtime-key` header must carry a valid credential |
| `public`               | No                  | Requests are served without a credential             |

Private workspaces issue credentials via
`POST /api/v1/workspaces/:workspaceId/runtime-credentials` (see
[Authentication](Authentication.md#5-runtime-credentials)). The `fp_rt_...`
secret is shown only when issued or rotated.

Send it on runtime requests with the `x-runtime-key` header:

```bash
curl http://localhost:3000/m/my-api/users/42 \
  -H "x-runtime-key: fp_rt_..."
```

Rules:

- Only the SHA-256 hash is stored; comparison is constant-time.
- Management API keys (`fp_live_...`), session cookies, and missing or
  malformed credentials are all rejected with `401 unauthorized`.
- Unknown workspace slugs return `404 workspace_not_found` **before** any
  credential check, so private workspaces do not leak their existence.
- Public workspaces ignore credentials entirely — sending one neither helps
  nor hurts.

## Matching

The runtime picks the best enabled mock for the request method and path:

1. Method must match exactly (`GET` mock does not serve `POST`).
2. Paths are compared segment-by-segment. Static segments must be identical;
   `:param` segments match any single non-empty segment and capture it.
3. Exact (fully static) routes take precedence over parameterized routes.
   Among parameterized routes, the one with more static segments wins.
   Remaining ties break on the path string, so matching is deterministic.
4. Disabled mocks are never served.

Examples for a workspace with these mocks:

| Mock `method` + `path` | `GET /m/ws/users/new` | `GET /m/ws/users/42` |
| ---------------------- | --------------------- | -------------------- |
| `GET /users/new`       | matches (static)      | —                    |
| `GET /users/:userId`   | —                     | matches              |

Dynamic parameters are captured for matching only — mock bodies are static
JSON, so there is no templating. `GET /users/:userId` serves the same body for
`/users/1` and `/users/999`.

## Responses

The runtime returns the mock's configured values:

- **Status** — the configured `statusCode`. Statuses that forbid a body
  (`204`, `205`, `304`) are sent with an empty body regardless of the
  configured `body`.
- **Headers** — the configured response headers, plus
  `content-type: application/json` when the mock does not set one.
- **Body** — the configured JSON value, serialized as JSON (a configured
  string `"hi"` is sent as `"hi"` including quotes).
- **Delay** — the configured `delayMs` is awaited before responding.

## Rate limiting

Runtime requests are rate limited per workspace slug and client IP: **300
requests per minute** by default, adjustable with the
`RUNTIME_RATE_LIMIT_MAX` environment variable. The limit is a fixed one-minute
window and returns the standard error envelope:

```json
{ "error": { "code": "rate_limited", "message": "Rate limit exceeded" } }
```

Rate-limited requests are rejected before mock matching and are not recorded
in request logs. The limit is in-memory per server instance — it is not
shared across replicas.

## Request logs

Every runtime request is recorded — served mocks, unmatched paths, and
unauthorized private-workspace attempts — except requests for unknown
workspace slugs. Owners inspect the history through
`GET /api/v1/workspaces/:workspaceId/logs`; see [Logs](Logs.md).

## Errors

Runtime errors use the same envelope as the management API:

```json
{ "error": { "code": "workspace_not_found", "message": "..." } }
```

| Status | Code                    | Meaning                                                  |
| ------ | ----------------------- | -------------------------------------------------------- |
| 401    | `unauthorized`          | Private workspace: missing or invalid runtime credential |
| 404    | `workspace_not_found`   | No workspace with that slug                              |
| 404    | `mock_not_found`        | No enabled mock matches the method and path              |
| 500    | `internal_server_error` | Unexpected failure                                       |
