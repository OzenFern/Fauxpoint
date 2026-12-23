# Fauxpoint Roadmap

> An implementation-focused roadmap for the Fauxpoint MVP. This document is both a progress tracker and a step-by-step guide for contributors.
>
> **Last reviewed:** 2026-12-23
> **Current position:** Phases 7–9 are complete. The MVP is deployed to Railway and production smoke tests pass.

## Product direction

Fauxpoint is an API-first HTTP mocking platform. A user authenticates, creates API keys, creates workspaces, configures mock endpoints, and exposes those mocks through runtime URLs for other applications to consume.

The MVP is backend-only. The priority is to build a secure management API and a dependable runtime mocking engine—not a dashboard or a large platform of advanced mocking features.

## MVP principles and decisions

These decisions reflect the current project direction. Change them deliberately, not as incidental implementation details.

| Area                             | MVP decision                                                                 |
| -------------------------------- | ---------------------------------------------------------------------------- |
| Runtime                          | Bun                                                                          |
| HTTP framework                   | Elysia v2 (release candidate)                                                |
| Database                         | PostgreSQL                                                                   |
| ORM                              | Drizzle with Bun SQL adapter (release candidate)                             |
| Authentication                   | Better Auth                                                                  |
| Request validation               | Elysia TypeBox                                                               |
| User sign-in                     | Username or email + password                                                 |
| Email uniqueness                 | Case-insensitive uniqueness                                                  |
| API-key management               | Better Auth API Key plugin                                                   |
| Management API authentication    | Better Auth API key                                                          |
| API-key rate limiting            | Better Auth API Key plugin, per key                                          |
| Management API prefix            | `/api/v1`                                                                    |
| Runtime API                      | One runtime route; workspace policy decides whether credentials are required |
| Workspace access default         | `private`                                                                    |
| Runtime credential               | Separate from management API keys                                            |
| Mock response                    | Static JSON for MVP                                                          |
| Database source of truth         | PostgreSQL                                                                   |
| Cache / distributed rate limiter | No Redis requirement for MVP                                                 |
| Frontend                         | Out of scope                                                                 |

### Important boundaries

- Better Auth owns user authentication, sessions, password recovery, username support, and API-key lifecycle.
- Fauxpoint's API-key management routes provide a clean application-facing interface over the Better Auth plugin. They must not create a second API-key storage or verification implementation.
- Management API keys and workspace runtime credentials are different secrets with different permissions.
- Every management operation must enforce ownership. A UUID is an identifier, not an authorization mechanism.
- Runtime access policy belongs to the workspace, not to individual mock definitions.
- Private workspaces require a runtime credential. Public workspaces do not.
- The runtime API must never accept a management API key as a substitute for a runtime credential.

## Progress at a glance

| Phase | Milestone                                  | Status      |
| ----- | ------------------------------------------ | ----------- |
| 0     | Project foundation                         | Complete    |
| 1     | Health checks, OpenAPI and test foundation | Complete    |
| 2     | PostgreSQL, Docker Compose and Drizzle     | Complete    |
| 3     | Authentication and API-key plugin setup    | Complete    |
| 4     | Fauxpoint API-key management routes        | Removed     |
| 5     | Workspace management                       | Complete    |
| 6     | Mock endpoint management                   | Complete    |
| 7     | Runtime mocking engine                     | Complete    |
| 8     | Request logging                            | Complete    |
| 9     | Hardening, documentation and MVP release   | In progress |

The current repository snapshot reports 153 passing tests across twelve files and a clean `bun run verify`. Re-run the checks before relying on that status.

---

## Phase 3 — Finish and commit authentication

**Goal:** Leave the authentication foundation clean, tested, documented, and committed before building product resources.

### Current implementation

- [x] Better Auth email/password authentication.
- [x] Better Auth session support.
- [x] Username plugin added.
- [x] API Key plugin added.
- [x] API-key prefix configured as `fp_live_`.
- [x] API-key expiry configured to 90 days.
- [x] API-key rate limit configured to 30 requests per minute.
- [x] `enableSessionForAPIKeys` configured.
- [x] Auth schema regenerated with username and API-key fields.
- [x] Migration generated and applied to resolve schema mismatch.
- [x] Tests expanded for username sign-up/sign-in and API-key lifecycle.
- [x] Tests cover `x-api-key` authentication on protected routes.
- [x] Test cleanup handles API-key rows.
- [x] Elysia rate limiter removed.
- [x] Test directory renamed from `test/` to `tests/`.
- [x] Tests run against a test-only auth instance using Better Auth's `testUtils` plugin.
- [x] Auth macro maps Better Auth `APIError`s to their real status codes (e.g. per-key rate limit returns 429).
- [x] Tests verify email normalization and case-insensitive uniqueness.
- [x] Tests verify per-key API rate-limit enforcement.

### Cleanup before commit

- [x] Run `bun fmt` and inspect the generated `auth-schema.ts` formatting.
- [x] Review the full migration SQL, including username uniqueness and API-key rate-limit defaults.
- [x] Review `git diff` and `git status`; confirm all intended files are included.
- [x] Update `AGENTS.md` to remove obsolete `elysia-rate-limiter` references.
- [x] Update `AGENTS.md` and other docs to use `tests/`, not `test/`.
- [x] Search the repository for stale rate-limiter references.
- [x] Confirm case-insensitive email uniqueness is enforced in PostgreSQL and email normalization is consistent in the application.
- [x] Verify the API-key plugin's configured rate limit is actually enforced on protected requests.
- [x] Verify the API-key secret is not returned by list/detail/update operations.
- [x] Run the full test suite.
- [x] Run the configured project checks.
- [x] Commit the coherent authentication changeset.

**Commit suggestion:** `feat(auth): add username and API key authentication`

### Notes

The current Better Auth `apikey.referenceId` column has no foreign key to the user table. Do not add one without checking Better Auth's supported schema and deletion lifecycle. The current test cleanup handles orphaned API-key rows manually; revisit lifecycle cleanup as part of auth hardening if needed.

Verified during cleanup: Better Auth normalizes emails to lowercase at sign-up, so the case-sensitive `unique` constraint on `user.email` is sufficient for case-insensitive uniqueness. The API-key plugin's per-key rate limit (30 requests/minute) is enforced on `x-api-key` requests; the auth macro maps Better Auth `APIError`s to their real status codes, so limit exhaustion returns 429 rather than 500.

Auth hardening (2026-12-21): the management API guard is API-key-only. `enableSessionForAPIKeys` is disabled so keys never mint sessions; `src/plugins/auth.ts` verifies `x-api-key` via `auth.api.verifyApiKey` and resolves the owner through `internalAdapter.findUserById`. Session cookies are rejected with 401 on `/api/v1/*` and remain valid only on `/api/auth/*`. `createAuthGuard` accepts `allowSessionAuth` for session-based consumers/tests. `trustedOrigins`, per-endpoint rate limits (including `/api-key/create`), and proxy-aware client-IP config (`TRUSTED_ORIGINS`, `TRUSTED_PROXIES`, `IP_ADDRESS_HEADERS` env vars) were added to `src/libs/auth.ts`.

**Exit criteria:** The authentication changes are committed, tests pass, generated schema and migrations agree, and repository guidance no longer describes removed infrastructure.

---

## Phase 4 — API-key management routes (removed)

**Status:** Removed. Better Auth's built-in `/api/auth/api-key/*` endpoints already provide API-key creation, listing, retrieval, update, and deletion, so dedicated `/api/v1/api-keys` wrapper routes are out of scope for the MVP. Management API consumers authenticate with an API key via the `x-api-key` header; key lifecycle is handled entirely through Better Auth.

---

## Phase 5 — Workspace management

**Goal:** Let each authenticated user create and manage isolated workspaces.

### Initial data model

Proposed `workspaces` table:

| Column             | Type           | Notes                                    |
| ------------------ | -------------- | ---------------------------------------- |
| `id`               | UUID           | Primary key                              |
| `user_id`          | UUID           | Foreign key to Better Auth user          |
| `name`             | TEXT           | User-facing workspace name               |
| `slug`             | TEXT           | Globally unique runtime identifier       |
| `access_mode`      | TEXT           | `private` or `public`; default `private` |
| `runtime_key_hash` | TEXT, nullable | Hash of private runtime credential       |
| `created_at`       | TIMESTAMPTZ    | Creation timestamp                       |
| `updated_at`       | TIMESTAMPTZ    | Last update timestamp                    |

Review whether any additional columns are required before generating the migration. Do not store the raw runtime credential.

### Routes

| Method   | Endpoint                          | Purpose               |
| -------- | --------------------------------- | --------------------- |
| `POST`   | `/api/v1/workspaces`              | Create a workspace    |
| `GET`    | `/api/v1/workspaces`              | List owned workspaces |
| `GET`    | `/api/v1/workspaces/:workspaceId` | Retrieve a workspace  |
| `PATCH`  | `/api/v1/workspaces/:workspaceId` | Update a workspace    |
| `DELETE` | `/api/v1/workspaces/:workspaceId` | Delete a workspace    |

### Implementation steps

- [x] Define the Drizzle workspace schema and relations.
- [x] Add foreign key from `user_id` to Better Auth's user table.
- [x] Add unique constraint/index for the workspace slug.
- [x] Add index for workspace ownership lookups.
- [x] Add a check constraint or equivalent validation for access mode.
- [x] Generate and inspect the migration.
- [x] Define TypeBox request/response schemas.
- [x] Implement workspace services.
- [x] Implement workspace controllers.
- [x] Implement ownership checks for every operation.
- [x] Implement slug validation and conflict handling.
- [x] Make `private` the default access mode.
- [x] Design secure runtime credential generation and hashing.
- [x] Add a credential creation/rotation flow that reveals the secret only once.
- [x] Ensure ordinary workspace responses never include the credential or its hash.
- [x] Add unit and integration tests.

### Runtime credential design

- `POST /api/v1/workspaces/:workspaceId/runtime-credentials` creates a credential on first call and rotates it on subsequent calls, returning the plaintext secret exactly once per call.
- Credentials use the `fp_rt_` prefix followed by 32 random bytes encoded as base64url.
- Only the SHA-256 hex digest is stored in `runtime_key_hash`; verification compares digests.
- Workspace responses expose `hasRuntimeCredential` (boolean) so clients can tell whether a credential exists without ever seeing the secret or hash.

### Tests and acceptance criteria

- [x] Create, list, retrieve, update, and delete workspaces.
- [x] Listing returns only the authenticated user's workspaces.
- [x] Another user cannot retrieve, update, or delete a workspace by guessing its ID.
- [x] Duplicate slugs are rejected.
- [x] Invalid access modes are rejected.
- [x] A workspace defaults to `private`.
- [x] Runtime credentials are not exposed in ordinary responses.
- [x] Database constraints enforce ownership and uniqueness invariants.

**Exit criteria:** Users can manage isolated workspaces through the management API.

### Error handling

Implemented alongside Phase 5:

- `AppError` (`src/libs/errors.ts`) is the base class for domain errors; feature errors such as `WorkspaceError` and `NotReadyError` extend it and carry `status`, `code`, `message`, and an optional `responseBody` override.
- `src/plugins/error-handler.ts` is registered with `.onError` on the root app instance and maps `AppError`, Elysia `ValidationError`/`ParseError`/`NotFound`, and unexpected errors to a consistent `{ error: { code, message } }` envelope. Plugin-scoped `.onError` only covers that plugin's routes, so the handler must stay on the root instance.
- `NotReadyError` uses `responseBody` to preserve the `/health/ready` payload shape.
- Error logging is owned by `errorHandler`; the request logger emits exactly one access entry per request and no longer uses `@bogeychan/elysia-logger`'s auto-logging (the package is still used for its pino formatters/serializers in `src/libs/logger.ts`).

---

## Phase 6 — Mock endpoint management

**Goal:** Let workspace owners configure the HTTP responses that Fauxpoint will serve.

### Initial data model

Proposed `mocks` table:

| Column         | Type        | Notes                                 |
| -------------- | ----------- | ------------------------------------- |
| `id`           | UUID        | Primary key                           |
| `workspace_id` | UUID        | Foreign key to workspace              |
| `method`       | TEXT        | Supported HTTP method                 |
| `path`         | TEXT        | Mock route path                       |
| `status_code`  | INTEGER     | HTTP response status                  |
| `headers`      | JSONB       | Configured response headers           |
| `body`         | JSONB       | Static JSON response body             |
| `delay_ms`     | INTEGER     | Optional response delay; default zero |
| `enabled`      | BOOLEAN     | Whether the mock is active            |
| `created_at`   | TIMESTAMPTZ | Creation timestamp                    |
| `updated_at`   | TIMESTAMPTZ | Last update timestamp                 |

The initial uniqueness rule is one mock per `(workspace_id, method, path)`. Revisit it if route-pattern matching reveals that a more sophisticated conflict rule is needed.

### Routes

| Method   | Endpoint                                        | Purpose              |
| -------- | ----------------------------------------------- | -------------------- |
| `POST`   | `/api/v1/workspaces/:workspaceId/mocks`         | Create a mock        |
| `GET`    | `/api/v1/workspaces/:workspaceId/mocks`         | List workspace mocks |
| `GET`    | `/api/v1/workspaces/:workspaceId/mocks/:mockId` | Retrieve a mock      |
| `PATCH`  | `/api/v1/workspaces/:workspaceId/mocks/:mockId` | Update a mock        |
| `DELETE` | `/api/v1/workspaces/:workspaceId/mocks/:mockId` | Delete a mock        |

### Implementation steps

- [x] Confirm supported HTTP methods for the MVP: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, and `OPTIONS`.
- [x] Define the Drizzle schema, relations, constraints, and indexes.
- [x] Generate and inspect the migration.
- [x] Define TypeBox schemas for create, update, list, detail, and response contracts.
- [x] Validate paths and supported methods.
- [x] Validate status-code range.
- [x] Validate response headers and reject unsafe header names/values.
- [x] Validate JSON response body.
- [x] Validate delay bounds and prevent unreasonable delays.
- [x] Implement CRUD services.
- [x] Implement CRUD routes.
- [x] Enforce workspace ownership for every operation.
- [x] Handle duplicate method/path definitions.
- [x] Support enabling and disabling mocks.
- [x] Add unit and integration tests.

### MVP boundaries

- Static JSON response bodies only.
- No arbitrary JavaScript execution.
- No response templating.
- No sequential response scenarios.
- No conditional response rules.
- No proxying to upstream services.

### Tests and acceptance criteria

- [x] Full mock CRUD works.
- [x] Duplicate method/path definitions are rejected.
- [x] Invalid methods, paths, status codes, headers, bodies, and delays are rejected.
- [x] Disabled mocks remain stored and can be toggled through the management API; runtime exclusion is covered by Phase 7.
- [x] Users cannot access mocks belonging to another user's workspace.
- [x] Parent workspace ownership is checked for nested mock operations.

**Exit criteria:** A user can configure and maintain static mock responses entirely through the management API.

### Implementation notes

- Mock paths are canonical workspace-relative paths (`/users/:userId`); dynamic parameters are whole `:name` segments and must be unique within a path.
- Response headers are normalized to lowercase. Hop-by-hop, framing, and server-controlled headers are rejected; see `docs/Mocks.md` for the full policy.
- `delayMs` is bounded to 0–5000 ms, and `statusCode` to 100–599.
- `body` is any JSON value and is required on create; `PATCH` can set it to `null` explicitly.

---

## Phase 7 — Runtime mocking engine

**Goal:** Accept incoming HTTP requests and return the configured mock response.

### Runtime route

Initial route shape:

```http
ANY /m/:workspaceSlug/*
```

Example:

```http
GET /m/my-workspace/users
```

The runtime resolves the workspace, applies its access policy, finds a matching mock, and returns the configured status, headers, and JSON body.

### Runtime request flow

1. Extract the workspace slug and requested path.
2. Resolve the workspace.
3. Reject unknown or unavailable workspaces.
4. Apply workspace access policy:
   - `private`: require and verify the workspace runtime credential.
   - `public`: allow the request without a runtime credential.
5. Extract the incoming HTTP method and path.
6. Find an enabled mock belonging to that workspace.
7. Apply the configured delay.
8. Return the configured status, headers, and JSON body.
9. Record the request outcome for the logging phase.

Management API keys must not be accepted as runtime credentials.

### Implementation steps

- [x] Create a dedicated runtime feature.
- [x] Define runtime request/response contracts.
- [x] Implement workspace lookup by slug.
- [x] Implement private workspace credential verification.
- [x] Implement public workspace access.
- [x] Implement request method/path extraction.
- [x] Implement exact path matching.
- [x] Implement dynamic route parameters.
- [x] Define and test static-route precedence over dynamic routes.
- [x] Ensure matching is scoped to the resolved workspace.
- [x] Ignore disabled mocks.
- [x] Apply configured delay safely.
- [x] Construct the HTTP response from configured status, headers, and JSON body.
- [x] Define behavior for unknown workspace, unauthorized request, and unmatched mock.
- [x] Add runtime unit and integration tests.

### Suggested runtime module layout

```text
src/routes/runtime/
├── index.ts       # Elysia runtime route
├── service.ts     # Workspace/mock lookup and orchestration
├── model.ts       # Runtime contracts
├── matcher.ts     # Pure route-matching logic
└── response.ts    # Response construction
```

Keep `matcher.ts` independent of Elysia and Drizzle. It should be possible to test route matching with plain inputs and outputs.

### Tests and acceptance criteria

- [x] Exact path matching works.
- [x] Dynamic path parameters work.
- [x] Static routes take precedence over dynamic routes.
- [x] HTTP methods are matched correctly.
- [x] Matching never crosses workspace boundaries.
- [x] Disabled mocks are not served.
- [x] Unknown workspaces return the documented error.
- [x] Unmatched requests return the documented error.
- [x] Private workspaces reject missing and invalid runtime credentials.
- [x] Public workspaces accept requests without runtime credentials.
- [x] Management API keys are rejected as runtime credentials.
- [x] Configured status, headers, JSON body, and delay are respected.

**Exit criteria:** A consuming application can call a workspace runtime URL and receive its configured mock response under the correct access policy.

### Implementation notes

- Runtime URLs are `ANY /m/:workspaceSlug` and `ANY /m/:workspaceSlug/*`; the path after the slug is the mock-relative path (`""` maps to `/`). Only the URL pathname is matched — query strings are ignored. `normalizeRequestPath` ensures a leading slash, collapses repeated slashes, and drops the trailing slash before matching.
- Runtime credentials are sent in the `x-runtime-key` header. Verification hashes the presented value with SHA-256 and compares digests in constant time; the stored hash format is identical to the one produced by the workspace service.
- Error contract: unknown slug → `404 workspace_not_found` (checked before credentials, so private workspaces do not leak existence); private workspace with missing/invalid credential → `401 unauthorized`; no enabled mock match → `404 mock_not_found`.
- `matcher.ts` is pure and Elysia/Drizzle-free. Precedence: the route with the fewest `:param` segments wins (equivalent to "most static segments" since all candidates have equal segment counts); path string order breaks remaining ties deterministically.
- Responses are built as raw `Response` objects: configured headers are applied, `content-type: application/json` is added when absent, the body is `JSON.stringify`ed, and `204`/`205`/`304` statuses are sent with an empty body. Configured status codes below 200 cannot be represented by the Fetch `Response` API and surface as `500 internal_server_error`.
- Runtime routes live outside `/api/v1` and carry no auth guard; they are documented under the "Runtime" tag in the OpenAPI output.

---

## Phase 8 — Request logging

**Goal:** Let workspace owners inspect how their mock endpoints are being consumed.

### Initial data model

Proposed `request_logs` table:

| Column             | Type           | Notes                             |
| ------------------ | -------------- | --------------------------------- |
| `id`               | BIGINT         | Primary key                       |
| `workspace_id`     | UUID           | Workspace reference               |
| `mock_id`          | UUID, nullable | Matched mock; null when unmatched |
| `method`           | TEXT           | Incoming HTTP method              |
| `path`             | TEXT           | Requested path                    |
| `status_code`      | INTEGER        | Returned status                   |
| `response_time_ms` | INTEGER        | Measured request duration         |
| `created_at`       | TIMESTAMPTZ    | Request timestamp                 |

Keep the first version small. Additional metadata such as user agent, referrer, and client IP can be considered later with a clear privacy and retention policy.

Never log API keys, runtime credentials, authorization headers, passwords, or other secrets.

### Routes

| Method | Endpoint                                      | Purpose              |
| ------ | --------------------------------------------- | -------------------- |
| `GET`  | `/api/v1/workspaces/:workspaceId/logs`        | List workspace logs  |
| `GET`  | `/api/v1/workspaces/:workspaceId/logs/:logId` | Retrieve a log entry |

### Implementation steps

- [x] Define the Drizzle schema and migration.
- [x] Decide which outcomes are logged, including unmatched and unauthorized runtime requests.
- [x] Implement request timing.
- [x] Record successful mock responses.
- [x] Record unmatched requests.
- [x] Record safe metadata for authentication failures.
- [x] Ensure logging never stores credentials or sensitive headers.
- [x] Add pagination.
- [x] Add filters for method, status, and date range.
- [x] Enforce workspace ownership on log reads.
- [x] Add indexes for common filters and ordering.
- [x] Define a retention/deletion strategy.
- [x] Add tests for logging, filtering, pagination, and ownership.

**Exit criteria:** Workspace owners can inspect their request history without exposing secrets or another user's traffic.

### Implementation notes

- `request_logs.id` is a `bigserial` exposed to clients as a decimal string; it doubles as the pagination cursor (ids are monotonically increasing, so `id < cursor` pages backward in time).
- Logged outcomes: served mocks (`mockId` set), unmatched requests (`404`, `mockId` null), unauthorized private-workspace requests (`401`, `mockId` null), and post-match server errors (`500`). Requests for unknown slugs are not logged — `request_logs.workspace_id` is required and there is no workspace to attribute them to. `/api/v1/*` and `/api/auth/*` traffic is not logged.
- `RuntimeError` carries an optional `workspaceId` so the runtime route can attribute failures; `serveMock` returns the mock and workspace ids alongside the response contract.
- Log inserts are best-effort: a failed insert is reported through the pino logger and never fails the runtime request.
- List endpoint: `GET /api/v1/workspaces/:workspaceId/logs` returns `{ logs, nextCursor }` (newest first, default limit 50, max 200) with `method`, `status`, `from`, and `to` filters. `GET .../logs/:logId` returns one entry. Both live in `src/routes/logs/`.
- Retention: no automatic expiry in the MVP. Entries cascade-delete with their workspace; deleting a mock sets `mockId` to null while keeping the entry.
- Entries store only method, path, status, timing, and mock reference — never credentials, authorization headers, or bodies.

---

## Phase 9 — Hardening, documentation, and MVP release

**Goal:** Make the MVP safe to deploy, understandable to consume, and maintainable.

### Security and reliability

- [x] Review authentication and authorization boundaries.
- [x] Verify ownership checks on every management resource.
- [x] Verify API-key expiration, revocation, and per-key rate limiting.
- [x] Add runtime rate limiting as a separate policy from management API key limits.
- [x] Apply request-body size limits.
- [x] Review CORS configuration.
- [x] Review response-header validation.
- [x] Redact secrets from logs and errors.
- [x] Ensure error responses do not expose stack traces or SQL details.
- [x] Review database constraints, indexes, and transactions.
- [x] Review workspace deletion and child-resource cleanup behavior.
- [x] Test migration behavior from a clean database.
- [x] Test graceful shutdown and resource cleanup.
- [x] Review production environment configuration.

### Testing

- [x] Run the complete unit and integration test suite.
- [x] Add tests for any uncovered authorization boundaries.
- [x] Test all management CRUD endpoints.
- [x] Test runtime matching and access modes.
- [x] Test API-key revocation and rate limits.
- [x] Test database migration from an empty database.
- [x] Run load tests with k6.
- [x] Document any known limitations and test gaps.

### API documentation

- [x] Ensure OpenAPI includes the Fauxpoint management endpoints.
- [x] Document Better Auth authentication routes and flows.
- [x] Document API-key creation and use.
- [x] Document workspace creation and access modes.
- [x] Document mock configuration and supported matching behavior.
- [x] Document runtime URLs and private workspace credentials.
- [x] Document request logs and pagination.
- [x] Document error response codes.
- [x] Include curl examples for common workflows.

### Deployment

- [x] Define production environment variables and validation.
- [x] Deploy PostgreSQL with backups.
- [x] Define a safe migration deployment procedure.
- [x] Configure HTTPS and reverse proxy behavior.
- [x] Configure production logging and monitoring.
- [x] Configure health checks.
- [x] Verify graceful shutdown.
- [x] Run production smoke tests.
- [x] Document backup and recovery procedures.

**Exit criteria:** The documented MVP can be deployed, configured, monitored, and consumed by an external application.

### Status notes (2026-12-23)

- Verified: `drizzle-kit migrate` applies cleanly to an empty database (all 8 tables created).
- Verified: the committed `openapi.json` includes the logs endpoints; `requests/getting-started.http` now exercises the runtime URL and log listing end to end.
- Reviewed: no CORS plugin is installed — `/api/v1/*` emits no CORS headers (server-to-server API); Better Auth endpoints are restricted via `trustedOrigins`. Production env vars are defined in `.env.example`, documented in `docs/Self-Hosting.md`, and validated at startup by `src/env.ts` (`validateEnv` runs before `app.listen`; invalid config exits with variable names only, never values).
- Runtime rate limiting: `elysia-rate-limit` mounted only on the runtime instance (`src/plugins/rate-limit.ts`), keyed by workspace slug + client IP, 300 req/min default (`RUNTIME_RATE_LIMIT_MAX` env override). In-memory per instance — not shared across replicas. 429 responses use the standard error envelope; rate-limited requests are not written to `request_logs`.
- Docker: multi-stage `Dockerfile` (deps → AOT build → migrate → runtime) and `compose.yaml` `app`/`migrate` services verified end-to-end — `docker compose up -d --build` runs migrations then starts the app; `/health/live` and `/health/ready` return 200 in the container. `bun run dev` flow uses `docker compose up -d postgres` only.
- Verified: `docker stop` (SIGTERM to PID 1) drains the server, closes the DB pool, flushes the pino-roll file stream, and exits 0 — "Shutdown initiated"/"Shutdown completed" confirmed in `logs/fauxpoint.*.log` on the `logs_data` volume.
- Logs: file sink uses `pino-roll` (10 MB rotation, 3 files kept) writing `logs/fauxpoint.*.log`; compose persists them via the `logs_data` volume at `/app/logs`.
- Request bodies: `maxRequestBodySize` passed to `app.listen` (`src/index.ts`), default 1 MiB, `MAX_REQUEST_BODY_SIZE` env override. Verified: >1 MiB POST returns `413` before routing (bare response, no error envelope — documented in `docs/Errors.md`).
- k6: `tests/k6/` TypeScript suite (`config/options.ts`, `helpers/checks.ts`, `scenarios/{auth,health,mocks}.ts`, and smoke/load/stress/spike/soak entry points) runs against the local compose stack. Results vs the Dockerized app: smoke 55 req 0% fail p95 30ms; load 20 VUs/5m — 66.5k req @ ~158 rps, 0% fail, p95 12.7ms; stress to 200 VUs — 299k req @ ~900 rps, 0% fail, p95 213ms; spike 5→100→5 VUs — 50.6k req, 0% fail, p95 880ms with recovery; soak 10 VUs/20m — 20.5k req @ ~17 rps, 0.02% fail, p95 214ms, p99 538ms. Scripts self-provision a workspace + mocks and delete it in teardown. CI runs smoke only (`.github/workflows/ci.yml` job `k6-smoke`). Load+ profiles require `RUNTIME_RATE_LIMIT_MAX` raised locally (test-only; defaults unchanged).
- Deployment: the MVP is live at `https://fauxpoint-production.up.railway.app`. `docs/Self-Hosting.md` now documents Railway service variables, the `bun run db:migrate` pre-deploy command, Railway edge TLS/proxying, health endpoints, logging/monitoring, backups/PITR, and post-deploy smoke tests.
- Production smoke tests (2026-12-23): `/health/live` returned `200`, `/health/ready` returned `200` with database `up`, `/openapi/json` returned `200`, `/api/v1/workspaces` without an API key returned `401`, and an unknown runtime workspace returned `404 workspace_not_found`.
- Env validation: `src/env.ts` validates required variables plus `PORT`, `HOSTNAME`, `MAX_REQUEST_BODY_SIZE`, `RUNTIME_RATE_LIMIT_MAX`, `LOG_LEVEL`, and `LOG_REQUESTS` formats at startup; `tests/unit/env.test.ts` covers valid and invalid environments. `bun run verify` and `bun test` pass (160 tests).
- Remaining manual check: confirm Railway Postgres volume backups/PITR are enabled in the Railway console using the procedure in `docs/Self-Hosting.md`; no code blockers remain.

---

## Suggested feature directory structure

Create files as a feature is implemented; do not scaffold every future module prematurely.

```text
src/
├── index.ts
├── app.ts
├── env.ts
├── libs/
│   ├── auth.ts
│   └── db/
│       ├── index.ts
│       └── schema/
├── plugins/
│   ├── auth.ts
│   └── request-log.ts
└── routes/
    ├── workspaces/
    │   ├── index.ts
    │   ├── service.ts
    │   └── model.ts
    ├── mocks/
    │   ├── index.ts
    │   ├── service.ts
    │   └── model.ts
    ├── runtime/
    │   ├── index.ts
    │   ├── service.ts
    │   ├── model.ts
    │   ├── matcher.ts
    │   └── response.ts
    └── logs/
        ├── index.ts
        ├── service.ts
        └── model.ts

tests/
├── integration/
│   ├── helpers.ts
│   ├── app.test.ts
│   ├── auth.test.ts
│   ├── db.test.ts
│   ├── errors.test.ts
│   ├── health.test.ts
│   ├── logging.test.ts
│   ├── logs.test.ts
│   ├── mocks.test.ts
│   ├── runtime.test.ts
│   └── workspaces.test.ts
├── unit/
│   ├── mocks/
│   │   └── validation.test.ts
│   └── runtime/
│       └── matcher.test.ts
└── k6/
    ├── config/
    │   └── options.ts
    ├── helpers/
    │   └── checks.ts
    ├── scenarios/
    │   ├── auth.ts
    │   ├── health.ts
    │   └── mocks.ts
    ├── smoke.ts
    ├── load.ts
    ├── stress.ts
    ├── spike.ts
    └── soak.ts

drizzle/
```

Adapt this to the actual repository structure. Do not move existing files solely to match this example.

## Definition of done for a feature

A feature is complete only when:

1. Its behavior and API contract are defined.
2. Database schema and migration are reviewed, if applicable.
3. Input validation and error behavior are implemented.
4. Authorization and ownership rules are enforced.
5. Unit/integration tests cover success and failure cases.
6. Relevant tests and project checks pass.
7. API documentation is updated.
8. `ROADMAP.md` reflects the actual status.
9. The change is reviewed and committed.

## Post-MVP ideas

These are deliberately not part of the MVP. Revisit them only after the core product is stable.

- Team workspaces and collaboration.
- Dashboard and web interface.
- CLI.
- Multiple sequential responses.
- Conditional/scenario-based responses.
- Dynamic response templating.
- Request matching by headers or query parameters.
- Proxy mode.
- Import/export of mock definitions.
- Advanced analytics and retention controls.
- Redis-backed distributed caching or rate limiting, if scale requires it.
