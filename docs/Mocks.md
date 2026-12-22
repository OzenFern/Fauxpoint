# Mock endpoints

Mock endpoints are static HTTP responses owned by a workspace. They are managed
through the `/api/v1` management API with an `x-api-key`; they are not runtime
credentials.

| Method   | Endpoint                                        | Purpose              |
| -------- | ----------------------------------------------- | -------------------- |
| `POST`   | `/api/v1/workspaces/:workspaceId/mocks`         | Create a mock        |
| `GET`    | `/api/v1/workspaces/:workspaceId/mocks`         | List workspace mocks |
| `GET`    | `/api/v1/workspaces/:workspaceId/mocks/:mockId` | Retrieve a mock      |
| `PATCH`  | `/api/v1/workspaces/:workspaceId/mocks/:mockId` | Update a mock        |
| `DELETE` | `/api/v1/workspaces/:workspaceId/mocks/:mockId` | Delete a mock        |

Every operation checks that the workspace belongs to the authenticated API
key's user. Foreign or missing workspaces return `404 workspace_not_found`;
missing mocks in an owned workspace return `404 mock_not_found`.

## Mock fields

| Field        | Type      | Rules                                                         |
| ------------ | --------- | ------------------------------------------------------------- |
| `method`     | string    | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, or `OPTIONS` |
| `path`       | string    | Runtime path below; max 512 characters                        |
| `statusCode` | integer   | 100–599                                                       |
| `headers`    | object    | Optional response headers; defaults to `{}`                   |
| `body`       | JSON      | Required on create; any JSON value, including `null`          |
| `delayMs`    | integer   | Optional response delay, 0–5000 ms; defaults to `0`           |
| `enabled`    | boolean   | Optional; defaults to `true`                                  |
| `id`         | UUID      | Assigned by Fauxpoint                                         |
| `createdAt`  | timestamp | ISO 8601                                                      |
| `updatedAt`  | timestamp | ISO 8601                                                      |

`PATCH` accepts any subset of the writable fields and requires at least one.
Omitted fields are preserved; `body: null` is a real JSON `null` body, not an
omission.

## Route paths

Paths are workspace-relative and canonical:

- Must start with `/`.
- `/` is allowed; other paths must not end with `/`.
- No empty segments (`//`), `.`/`..` segments, query strings, or fragments.
- Visible ASCII only; percent-encoded octets must be valid (`%20`, not `%zz`).
- Dynamic parameters use a whole path segment: `/users/:userId`.
- Parameter names match `[A-Za-z_][A-Za-z0-9_]*` and cannot repeat in one path.
- Static segments cannot contain `:`; colon is reserved for parameters.

Examples:

```text
/
/users
/users/123
/users/:userId
/orders/:orderId/items/:itemId
/files/report%20final.pdf
```

A `(workspace, method, path)` pair is unique. The same path may be used with
different methods, and different workspaces may reuse the same method/path.
Duplicate definitions return `409 mock_route_conflict`.

## Response headers

`headers` is a string-to-string object with at most 30 entries. Names are
normalized to lowercase before storage.

Allowed examples:

```json
{
  "Content-Type": "application/json",
  "X-Request-Id": "demo-123",
  "Cache-Control": "no-store"
}
```

Rejected by policy:

- Invalid header names or values containing control characters/newlines.
- Values with leading/trailing whitespace or non-ASCII characters.
- Duplicate names that differ only by case.
- Hop-by-hop, framing, and server-controlled headers:
  `connection`, `content-encoding`, `content-length`, `date`, `host`,
  `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `server`, `te`,
  `trailer`, `transfer-encoding`, and `upgrade`.

## Example

Create a mock:

```bash
curl -X POST "http://localhost:3000/api/v1/workspaces/$WORKSPACE_ID/mocks" \
  -H "content-type: application/json" \
  -H "x-api-key: fp_live_..." \
  -d '{
    "method": "GET",
    "path": "/users/:userId",
    "statusCode": 200,
    "headers": {
      "Content-Type": "application/json",
      "X-Mock": "fauxpoint"
    },
    "body": {
      "id": "user_123",
      "name": "Ada"
    },
    "delayMs": 100,
    "enabled": true
  }'
```

Response:

```json
{
  "id": "8b8f9f0e-...",
  "method": "GET",
  "path": "/users/:userId",
  "statusCode": 200,
  "headers": {
    "content-type": "application/json",
    "x-mock": "fauxpoint"
  },
  "body": {
    "id": "user_123",
    "name": "Ada"
  },
  "delayMs": 100,
  "enabled": true,
  "createdAt": "2026-12-22T00:00:00.000Z",
  "updatedAt": "2026-12-22T00:00:00.000Z"
}
```

Disable it without deleting the definition:

```bash
curl -X PATCH "http://localhost:3000/api/v1/workspaces/$WORKSPACE_ID/mocks/$MOCK_ID" \
  -H "content-type: application/json" \
  -H "x-api-key: fp_live_..." \
  -d '{"enabled": false}'
```

Disabled mocks remain stored and are returned by the management API. The
runtime engine will ignore them when serving requests.

## Errors

| Status | Code                  | Meaning                                               |
| ------ | --------------------- | ----------------------------------------------------- |
| 401    | `unauthorized`        | Missing or invalid management API key                 |
| 404    | `workspace_not_found` | Workspace missing or owned by another user            |
| 404    | `mock_not_found`      | Mock missing in an owned workspace                    |
| 409    | `mock_route_conflict` | Method/path pair already exists in the workspace      |
| 422    | `validation_error`    | Invalid method, path, status, headers, body, or delay |
