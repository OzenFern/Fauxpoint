# Errors

Management API errors (`/api/v1/*`) and runtime errors (`/m/*`) use a
consistent envelope:

```json
{ "error": { "code": "workspace_slug_conflict", "message": "..." } }
```

`/api/auth/*` endpoints are Better Auth's own and return its error shapes, not
this envelope.

| Status | Code                      | Meaning                                                                                                  |
| ------ | ------------------------- | -------------------------------------------------------------------------------------------------------- |
| 400    | `invalid_request`         | Malformed request body                                                                                   |
| 401    | `unauthorized`            | Missing/invalid API key on `/api/v1/*`, or missing/invalid runtime credential on `/m/*`                  |
| 404    | `not_found`               | Unknown route                                                                                            |
| 404    | `workspace_not_found`     | Workspace missing or owned by someone else                                                               |
| 404    | `mock_not_found`          | Mock missing in an owned workspace, or no enabled mock matches a runtime request                         |
| 404    | `log_not_found`           | Log entry missing in an owned workspace                                                                  |
| 409    | `workspace_slug_conflict` | Slug already taken                                                                                       |
| 409    | `mock_route_conflict`     | Mock method/path pair already exists in the workspace                                                    |
| 422    | `validation_error`        | Request failed schema validation                                                                         |
| 429    | `rate_limited`            | Per-key API limit exceeded (30 req/min), or runtime rate limit exceeded (300 req/min per workspace + IP) |
| 500    | `internal_server_error`   | Unexpected failure                                                                                       |

Notes:

- A valid session cookie sent to `/api/v1/*` is rejected with
  `401 unauthorized` — the management API accepts API keys only.
- Ownership failures return `404` rather than `403` so resource existence is
  not leaked across users.
- Rate limits also apply to `/api/auth/*` (Better Auth's own responses);
  see [Authentication](Authentication.md#common-failures).
- Request bodies larger than `MAX_REQUEST_BODY_SIZE` (default 1 MiB) are
  rejected by the HTTP server before routing with a bare
  `413 Request Entity Too Large` — no JSON envelope, on every route including
  `/m/*`.
