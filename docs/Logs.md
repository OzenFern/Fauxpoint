# Request logs

Every request to a workspace's runtime URL (`/m/:workspaceSlug/*`) is recorded
so workspace owners can see how their mocks are being consumed. Logs are
read through the management API and require an API key.

## What is recorded

| Field            | Meaning                                                              |
| ---------------- | -------------------------------------------------------------------- |
| `id`             | BIGINT primary key, exposed as a decimal string                      |
| `mockId`         | The matched mock, or `null` when no mock matched (or it was deleted) |
| `method`         | Incoming HTTP method                                                 |
| `path`           | Mock-relative path that was requested (query string excluded)        |
| `statusCode`     | HTTP status returned to the caller                                   |
| `responseTimeMs` | Total request duration in milliseconds, including mock delay         |
| `createdAt`      | Request timestamp (ISO 8601)                                         |

Recorded outcomes:

- **Served mocks** — `mockId` and the configured status are recorded.
- **Unmatched requests** — `404 mock_not_found`, `mockId: null`.
- **Unauthorized requests** — `401 unauthorized` on private workspaces with a
  missing or invalid `x-runtime-key`, `mockId: null`.
- **Server errors after a match** — recorded as `500`.

Not recorded:

- Requests for unknown workspace slugs (`404 workspace_not_found`) — there is
  no workspace to attribute them to.
- Requests rejected by the runtime rate limiter (`429`) — they are turned away
  before mock matching.
- Requests to `/api/v1/*` and `/api/auth/*` — only runtime traffic is logged.

Log entries never contain credentials, authorization headers, or request
bodies. Only the method, path, status, timing, and mock reference are stored.

## Endpoints

```http
GET /api/v1/workspaces/:workspaceId/logs
GET /api/v1/workspaces/:workspaceId/logs/:logId
```

Both enforce workspace ownership — another user's workspace returns
`404 workspace_not_found`, and a log id that does not belong to the workspace
returns `404 log_not_found`.

### List

```json
{
  "logs": [
    {
      "id": "42",
      "mockId": "6f1c...",
      "method": "GET",
      "path": "/users/123",
      "statusCode": 200,
      "responseTimeMs": 3,
      "createdAt": "2026-12-22T13:00:00.000Z"
    }
  ],
  "nextCursor": "41"
}
```

Entries are returned newest first.

### Query parameters

| Parameter | Type    | Description                                      |
| --------- | ------- | ------------------------------------------------ |
| `limit`   | integer | Page size, 1–200 (default 50)                    |
| `cursor`  | string  | `nextCursor` from the previous page              |
| `method`  | string  | Exact HTTP method, e.g. `GET`                    |
| `status`  | integer | Exact status code, 100–599                       |
| `from`    | string  | ISO 8601 timestamp; only entries at or after it  |
| `to`      | string  | ISO 8601 timestamp; only entries at or before it |

```bash
curl "http://localhost:3000/api/v1/workspaces/$WS/logs?status=404&limit=25" \
  -H "x-api-key: $FP_API_KEY"
```

`nextCursor` is `null` on the last page. Pass it back as `cursor` to fetch
the next page; results remain consistent because the cursor is the last seen
log id.

### Retention

There is no automatic expiry in the MVP: entries live until their workspace is
deleted (logs cascade with the workspace), or until the matched mock is
deleted (the entry is kept with `mockId: null`).
