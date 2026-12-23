# AGENTS.md

Instructions for contributors and coding agents working on Fauxpoint.

## Project overview

Fauxpoint is an API-first HTTP mocking platform. Users authenticate, create API keys, organize mock endpoints into workspaces, and expose configured HTTP responses through runtime URLs.

The MVP is a backend-only application. Prioritize a reliable management API, workspace isolation, a predictable mock-matching engine, and safe runtime access. Do not introduce dashboard, CLI, team collaboration, or advanced mocking features unless the project owner explicitly changes the scope.

Read `ROADMAP.md` before starting substantial work. It is the implementation plan and records the current milestone status.

## Current stack

- Runtime: Bun.
- HTTP framework: Elysia v2 (release candidate).
- Database: PostgreSQL, run locally with Docker Compose.
- ORM: Drizzle, using the Bun SQL adapter (release candidate).
- Authentication: Better Auth.
- Validation: Elysia TypeBox schemas.
- Tests: Bun test runner.
- Logging: pino, integrated with Elysia through `@bogeychan/elysia-logger`.
- API documentation: the repository's existing Elysia OpenAPI setup.

Use the versions already pinned in the repository. Do not upgrade release-candidate dependencies or replace libraries without discussing the trade-off first.

## Repository conventions

- Follow the existing project structure before creating new top-level folders.
- Organize application code by feature under `src/routes/`.
- A feature may contain:
  - `index.ts` for Elysia routes and HTTP concerns.
  - `service.ts` for business rules and data access.
  - `model.ts` for request/response schemas and derived types.
  - Additional focused files when a feature genuinely needs them.
- Keep route handlers thin. Validate and extract HTTP input in the route, then pass only the values a service needs.
- Keep services independent of Elysia request context wherever practical.
- Put shared Elysia lifecycle behavior and request-aware functionality in `src/plugins/`.
- Put shared non-HTTP helpers and clients in `src/libs/`.
- Keep feature-specific queries and helpers inside the feature that owns them.
- Use named exports and explicit function inputs.
- Prefer small, readable functions over generic abstractions.
- Do not add a repository layer merely to wrap Drizzle calls.
- Do not create files or layers that add no meaningful separation.

Follow the Elysia feature-based pattern: controller (`index.ts`) handles HTTP, service handles business operations, and model describes API inputs and outputs. Database schemas describe persistence; API models describe the public contract. Do not expose database rows directly when they contain internal or sensitive fields.

## Setup and common commands

Use Bun for package scripts and runtime commands.

```sh
bun install
docker compose up -d
bun run dev
```

The exact development script is defined by `package.json`; inspect it rather than guessing if it differs.

Common project checks:

```sh
bun test
bun run verify
bun fmt
```

- `bun test` runs the test suite.
- `bun run verify` runs the repository's full verification (format check, `bun lint --type-aware`, and typecheck). Inspect `package.json` to confirm its exact contents.
- `bun fmt` formats the repository according to its configured formatter.
- Run the relevant Drizzle migration commands from the existing package scripts. Do not invent or substitute migration commands; inspect `package.json` and the Drizzle configuration first.

When a task changes database behavior, ensure the local PostgreSQL service is running and apply the appropriate migration before relying on integration-test results.

## Implementation workflow

For each feature, work in small vertical slices:

1. Inspect the existing implementation, schemas, package scripts, tests, and relevant documentation.
2. Confirm the feature's expected behavior and API contract before coding.
3. Identify database changes and constraints.
4. Add or update request and response validation schemas.
5. Implement business logic in the feature service.
6. Add thin Elysia route handlers.
7. Add unit tests for isolated business logic and integration tests through the application.
8. Run focused tests, then the full test suite and project checks.
9. Update `ROADMAP.md` and the relevant documentation. `docs/` is the source of truth for user-facing docs — update it whenever a route, feature, auth flow, or error contract is added or changed (the GitHub wiki is generated from it).
10. Summarize changed files, tests run, migration impact, and any remaining work.

Do not implement an entire milestone in one unreviewable change. Finish and test one coherent slice at a time.

## API design conventions

- Keep Better Auth's default authentication routes unless the project owner explicitly requests a change.
- Keep Fauxpoint's own management endpoints under `/api/v1`.
- Use plural resource names.
- Nest resources when the child belongs to a parent, for example:
  - `/api/v1/workspaces/:workspaceId/mocks`
  - `/api/v1/workspaces/:workspaceId/logs`
- Use HTTP methods consistently:
  - `POST` to create.
  - `GET` to retrieve.
  - `PATCH` to partially update.
  - `DELETE` to delete or revoke.
- Use stable, documented error codes and appropriate HTTP status codes.
- Validate all external input at the HTTP boundary with TypeBox.
- Define response schemas for public endpoints where they improve contract safety.
- Do not return internal database fields, password hashes, API-key hashes, runtime-key hashes, or full API-key secrets.
- Keep management API authentication separate from runtime mock authentication.

### Authentication and API keys

- Better Auth owns user registration, login, sessions, password recovery, and username authentication.
- Use Better Auth's Username plugin for username support.
- Normalize email addresses consistently and retain a database-level case-insensitive uniqueness guarantee.
- Better Auth's API Key plugin owns API-key creation, verification, storage, expiration, and configured per-key rate limiting.
- Better Auth's built-in rate limiting protects the `/api/auth/*` endpoints. There is no separate HTTP rate-limit package; introduce one only if a concrete need is demonstrated.
- Do not create a second API-key table or custom key hashing/verification flow.
- The current API-key configuration uses the `fp_live_` prefix, a 90-day expiry, and a 30-requests-per-minute per-key limit. `enableSessionForAPIKeys` is disabled: API keys never mint sessions. Treat the actual configuration in `src/libs/auth.ts` as authoritative.
- Users manage their API keys through Better Auth's built-in `/api/auth/api-key/*` endpoints using their authenticated session. Do not build `/api/v1/api-keys` wrapper routes or any second management interface over the plugin.
- Return the complete API-key secret only at creation time, if supported by the plugin's configured flow. Never return it from list, detail, or update operations.
- Verify the exact Better Auth plugin API and endpoint behavior against the installed version before use. Do not guess method names or request payloads.

### Authorization and ownership

- Management API requests are authenticated with a Better Auth API key. Session cookies are not accepted on `/api/v1/*`; the auth guard verifies the `x-api-key` header via `auth.api.verifyApiKey` and resolves the owning user without creating a session.
- Resolve the API key to its owning user and make that identity available to the request handler through a typed Elysia plugin or equivalent established project pattern.
- Never accept a user ID from the request body as proof of identity.
- Every workspace, mock, and log operation must enforce ownership through the authenticated user and parent-resource relationship.
- Knowing or guessing a UUID is never authorization.
- Query child resources through their parent workspace and verify ownership as part of the same operation.
- Add tests that prove one user cannot read, modify, or delete another user's resources.

### Workspace and runtime access

- A workspace belongs to one user in the MVP.
- Workspace slugs are globally unique if they are used as runtime URL identifiers.
- Workspace runtime access is configured at workspace level, not per mock.
- `private` is the default access mode; `public` explicitly allows unauthenticated runtime requests.
- Runtime credentials are separate from management API keys. Never accept a management API key as a runtime credential.
- For private workspaces, generate runtime credentials securely, store only a suitable hash, and reveal the secret only when created or rotated.
- Do not expose runtime credentials or their hashes in normal workspace responses.
- The runtime API uses one route and applies the workspace's access policy in its authentication flow.
- Keep route matching logic independent of Elysia and database access so it can be tested as pure logic.
- For the MVP, mock responses are static JSON. Do not add arbitrary JavaScript execution, response templating, sequential scenarios, or proxy behavior.

## Database and migrations

- PostgreSQL is the source of truth.
- Define application tables and relations with Drizzle.
- Generate migrations using the repository's configured Drizzle workflow, then inspect the generated SQL before applying it.
- Never silently edit an already-applied migration. Create a new migration for subsequent schema changes.
- Keep database constraints aligned with product invariants:
  - foreign keys for owned resources,
  - unique constraints for identifiers,
  - check constraints for finite state values,
  - indexes for ownership and common lookup paths.
- Use transactions when a business operation requires multiple writes to succeed or fail together.
- Do not add Redis or another infrastructure dependency for the MVP without a demonstrated requirement.
- Treat Better Auth's generated schema as plugin-owned. If it changes, use the supported Better Auth schema-generation workflow, inspect the diff, and keep the migration in sync.
- Do not add foreign keys to Better Auth plugin tables unless compatibility with the plugin's lifecycle and supported schema is established.

## Validation, errors, and responses

- Use Elysia TypeBox schemas for request validation and public response contracts.
- Derive TypeScript types from schemas where practical instead of maintaining duplicate interfaces.
- Keep database validation and business invariants in services as well as validating request shape at the route boundary.
- Return consistent error shapes with stable error codes.
- Do not leak SQL errors, stack traces, secrets, or internal implementation details to clients.
- Do not catch and suppress errors just to make a request appear successful.

## Logging and process lifecycle

- Use the shared pino logger from `src/libs/logger.ts` (`logger`, `closeLogger`). Do not use `console.*` in application code.
- The logger emits human-readable output on interactive terminals and JSON elsewhere; `logs/fauxpoint.*.log` receives structured entries at `debug` level and below via `pino-roll` (10 MB rotation, 3 files kept). The files are gitignored. The file path is overridable with `LOG_FILE`, and `LOG_REQUESTS=0` disables the per-request access log.
- Per-request logs are emitted automatically by the Elysia logger plugin in `src/app.ts`. Keep log payloads free of secrets; the logger already redacts common credential fields and does not log request bodies.
- `src/index.ts` owns process lifecycle: it handles `SIGINT`, `SIGTERM`, `SIGHUP`, and `SIGBREAK`, drains the server with `app.stop()`, closes the database pool via `closeDatabase()`, flushes log streams via `closeLogger()`, and force-exits after a timeout. Do not install competing signal handlers or shutdown logic elsewhere.
- Known platform limitation: `bun --watch` on Windows hard-exits the process immediately after dispatching a signal, so async cleanup cannot finish and buffered log writes are lost. The shutdown announcement is therefore written synchronously to fd 1; full graceful shutdown completes when running `bun src/index.ts` or `bun run start`.

## Testing requirements

- Add or update tests for every behavior change.
- Place tests under `tests/` (not `test/`).
- Use unit tests for pure functions and service-level business rules.
- Use `app.handle()` for HTTP/integration tests where appropriate.
- Cover success cases, invalid input, missing resources, authorization failures, and boundary conditions.
- For ownership-sensitive features, include cross-user access tests.
- For API keys, test creation, listing, update, revocation, invalid keys, and rate-limit behavior.
- For runtime behavior, test exact and dynamic route matching, method matching, static-route precedence, access modes, disabled mocks, missing mocks, configured response status/headers/body, and delay behavior.
- Tests must not depend on execution order. Clean up test-created records and avoid leaving orphaned data.
- Do not weaken or delete a test merely to make the suite pass; fix the implementation or explain why the expectation is wrong.

Before considering a change complete, run:

```sh
bun test
bun run verify
```

Run `bun fmt` when formatting has changed or generated files have been updated.

## Security requirements

- Never commit `.env`, credentials, private keys, production data, or real API-key/runtime-key values.
- Never print authentication secrets or authorization headers in logs or test output.
- Do not store raw API keys or runtime credentials in application tables.
- Redact sensitive headers and payload fields from request logs.
- Apply request-body size limits and validate response headers to prevent unsafe behavior.
- Do not allow user-controlled response headers to override hop-by-hop or security-sensitive server headers without an explicit, tested policy.
- Avoid logging full request bodies by default.
- Treat public runtime workspaces as intentionally public; do not accidentally make private workspaces public through defaults or partial updates.
- Check ownership before returning resource data, including nested resources.
- Avoid arbitrary code execution in mock definitions.

## Scope and dependency discipline

- Build the backend-only MVP described in `ROADMAP.md`.
- Do not add a frontend, dashboard, CLI, team system, Redis, microservices, or unrelated abstractions unless explicitly requested.
- Do not add a dependency when the existing stack can solve the problem cleanly.
- Ask before changing core dependencies, replacing Better Auth functionality, or changing a settled architectural decision.
- If a new requirement conflicts with this document or `ROADMAP.md`, explain the conflict and ask for a decision rather than silently changing the architecture.

## Documentation and commits

- Do not stage or commit files. Leave all changes in the working tree for the project owner to review and commit manually. This includes `git add`, `git commit`, and `git push`.
- Update `ROADMAP.md` when a milestone's status or implementation plan changes.
- Update API documentation when public routes or response contracts change, and keep `docs/` in sync with the implementation (it feeds the GitHub wiki).
- Keep documentation aligned with the actual implementation; do not mark work complete based only on code existing.
- Use concise conventional commit messages, for example:
  - `feat(workspaces): add workspace CRUD`
  - `fix(runtime): enforce private workspace credentials`
  - `test(mocks): cover route matching edge cases`
- Before committing, inspect `git diff` and `git status`, run relevant tests and checks, and ensure no secrets or unrelated changes are included.
