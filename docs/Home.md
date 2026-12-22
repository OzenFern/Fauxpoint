# Fauxpoint

Fauxpoint is an API-first HTTP mocking platform. You authenticate, create API
keys, organize mock endpoints into workspaces, and expose configured HTTP
responses through runtime URLs.

```text
GET https://api.fauxpoint.dev/m/my-workspace/users/123
```

- **Management API** (`/api/v1/*`) — workspaces and mock endpoints today;
  request logs are planned. Authenticated with an API key.
- **Runtime API** — workspace-scoped mock URLs. Planned.
- **Auth API** (`/api/auth/*`) — sign-up, sign-in, and API-key management,
  provided by Better Auth.

Backend-only MVP — no frontend, dashboard, or CLI.

## Get started

- [Quickstart](Quickstart.md) — install, run, and make your first authenticated request.
- [Authentication](Authentication.md) — sessions, API keys, and runtime credentials.
- [API Reference](API-Reference.md) — OpenAPI spec and endpoint conventions.
- [Errors](Errors.md) — error codes and response shapes.
- [Self-Hosting](Self-Hosting.md) — configuration and deployment notes.

Stack: Bun · TypeScript · Elysia · PostgreSQL · Drizzle ORM · Better Auth ·
Bun Test.
