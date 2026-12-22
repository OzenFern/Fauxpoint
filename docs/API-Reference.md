# API Reference

The committed OpenAPI 3.1 spec lives at [`openapi.json`](../openapi.json) in
the repository root.

- **Committed spec:** Fauxpoint's own routes — `/health/*`, `/api/v1/*`
  (workspaces, mocks, and request logs), and the `/m/*` runtime catch-all.
  It **excludes
  Better Auth's `/api/auth/*` endpoints**; see [Authentication](Authentication.md)
  for those. Mock field rules and examples are in [Mocks](Mocks.md); runtime
  URLs, matching, and credentials are in [Runtime](Runtime.md).
- **Live spec:** `http://localhost:3000/openapi/json` (Scalar UI at
  `/openapi`) additionally lists the `/api/auth/*` endpoints under a
  "Better Auth" tag. They are session-cookie based, so they carry no security
  scheme, and their request/response models are inlined rather than published
  as components.
- **Auth:** every `/api/v1` operation declares the `x-api-key` security
  scheme (API key in the `x-api-key` header). Health endpoints are public.
- **Errors:** error responses use the shared envelope documented in
  [Errors](Errors.md).

## Regenerate the spec

The spec is generated from the running server:

```bash
bun run dev      # in one terminal
bun run openapi  # in another — writes openapi.json at the repo root
```

`BASE_URL` overrides the default `http://localhost:3000`. The same spec is
served live at `http://localhost:3000/openapi/json`, with Scalar UI at
`/openapi`.

## Conventions

- Management endpoints live under `/api/v1`, use plural resource names, and
  nest children under their parent
  (`/api/v1/workspaces/:workspaceId/...`).
- `POST` creates, `GET` reads, `PATCH` partially updates, `DELETE` removes.
- Request bodies and responses are validated with TypeBox schemas; invalid
  input returns `422 validation_error`.
- Ownership is enforced per user — resources belonging to someone else return
  `404`, never `403`.
