# Fauxpoint Roadmap

> An implementation-focused roadmap for the Fauxpoint MVP. This document is both a progress tracker and a step-by-step guide for contributors.
>
> **Last reviewed:** 2026-12-18  
> **Current position:** Authentication is implemented and tested (38 passing tests). Phase 3 cleanup is nearly done — the changeset is ready to commit. Phase 4 is next.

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

| Phase | Milestone                                  | Status                                  |
| ----- | ------------------------------------------ | --------------------------------------- |
| 0     | Project foundation                         | Complete                                |
| 1     | Health checks, OpenAPI and test foundation | Complete                                |
| 2     | PostgreSQL, Docker Compose and Drizzle     | Complete                                |
| 3     | Authentication and API-key plugin setup    | Implemented; cleanup and commit pending |
| 4     | Fauxpoint API-key management routes        | Next                                    |
| 5     | Workspace management                       | Not started                             |
| 6     | Mock endpoint management                   | Not started                             |
| 7     | Runtime mocking engine                     | Not started                             |
| 8     | Request logging                            | Not started                             |
| 9     | Hardening, documentation and MVP release   | Not started                             |

The current repository snapshot reports 38 passing tests across four files and a clean type/check command. Re-run the checks before relying on that status.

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
- [ ] Commit the coherent authentication changeset.

**Commit suggestion:** `feat(auth): add username and API key authentication`

### Notes

The current Better Auth `apikey.referenceId` column has no foreign key to the user table. Do not add one without checking Better Auth's supported schema and deletion lifecycle. The current test cleanup handles orphaned API-key rows manually; revisit lifecycle cleanup as part of auth hardening if needed.

Verified during cleanup: Better Auth normalizes emails to lowercase at sign-up, so the case-sensitive `unique` constraint on `user.email` is sufficient for case-insensitive uniqueness. The API-key plugin's per-key rate limit (30 requests/minute) is enforced on `x-api-key` requests; the auth macro maps Better Auth `APIError`s to their real status codes, so limit exhaustion returns 429 rather than 500.

**Exit criteria:** The authentication changes are committed, tests pass, generated schema and migrations agree, and repository guidance no longer describes removed infrastructure.

---

## Phase 4 — API-key management routes

**Goal:** Give users a stable Fauxpoint API for managing their Better Auth API keys.

### Routes

| Method   | Endpoint               | Purpose                                     |
| -------- | ---------------------- | ------------------------------------------- |
| `POST`   | `/api/v1/api-keys`     | Create an API key                           |
| `GET`    | `/api/v1/api-keys`     | List the authenticated user's keys          |
| `GET`    | `/api/v1/api-keys/:id` | Retrieve key metadata                       |
| `PATCH`  | `/api/v1/api-keys/:id` | Update supported key metadata/configuration |
| `DELETE` | `/api/v1/api-keys/:id` | Revoke/delete a key                         |

These management routes require the user's Better Auth session. They are not protected by the API key being created or managed.

Keep Better Auth's default `/api/auth/*` routes intact. The Fauxpoint routes should call the supported Better Auth server/plugin API for the installed version. Confirm exact method names and payloads from the installed version's types and documentation—do not guess.

### Implementation steps

- [ ] Inspect the installed Better Auth API Key plugin types and server API.
- [ ] Decide which plugin-supported fields Fauxpoint exposes.
- [ ] Define TypeBox request and response schemas.
- [ ] Implement service functions that call the plugin's supported API.
- [ ] Implement thin Elysia controllers under `src/routes/api-keys/`.
- [ ] Enforce session authentication.
- [ ] Enforce that users can manage only their own keys.
- [ ] Return the full secret only in the creation response, if the plugin supports that flow.
- [ ] Never return the full secret in list, detail, or update responses.
- [ ] Document expiration and rate-limit behavior.
- [ ] Add integration tests.

### Tests and acceptance criteria

- [ ] Authenticated user can create a key.
- [ ] Authenticated user can list only their own keys.
- [ ] Authenticated user can retrieve their key metadata.
- [ ] Authenticated user can update supported metadata.
- [ ] Authenticated user can revoke a key.
- [ ] Unauthenticated users cannot manage keys.
- [ ] A user cannot read, update, or revoke another user's key.
- [ ] Revoked and invalid keys cannot authenticate management requests.
- [ ] API-key rate limiting is verified.
- [ ] No endpoint except key creation reveals the full secret.

**Exit criteria:** API-key CRUD works through `/api/v1/api-keys` without duplicating Better Auth's storage, hashing, verification, or lifecycle logic.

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

- [ ] Define the Drizzle workspace schema and relations.
- [ ] Add foreign key from `user_id` to Better Auth's user table.
- [ ] Add unique constraint/index for the workspace slug.
- [ ] Add index for workspace ownership lookups.
- [ ] Add a check constraint or equivalent validation for access mode.
- [ ] Generate and inspect the migration.
- [ ] Define TypeBox request/response schemas.
- [ ] Implement workspace services.
- [ ] Implement workspace controllers.
- [ ] Implement ownership checks for every operation.
- [ ] Implement slug validation and conflict handling.
- [ ] Make `private` the default access mode.
- [ ] Design secure runtime credential generation and hashing.
- [ ] Add a credential creation/rotation flow that reveals the secret only once.
- [ ] Ensure ordinary workspace responses never include the credential or its hash.
- [ ] Add unit and integration tests.

### Tests and acceptance criteria

- [ ] Create, list, retrieve, update, and delete workspaces.
- [ ] Listing returns only the authenticated user's workspaces.
- [ ] Another user cannot retrieve, update, or delete a workspace by guessing its ID.
- [ ] Duplicate slugs are rejected.
- [ ] Invalid access modes are rejected.
- [ ] A workspace defaults to `private`.
- [ ] Runtime credentials are not exposed in ordinary responses.
- [ ] Database constraints enforce ownership and uniqueness invariants.

**Exit criteria:** Users can manage isolated workspaces through the management API.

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

- [ ] Confirm supported HTTP methods for the MVP.
- [ ] Define the Drizzle schema, relations, constraints, and indexes.
- [ ] Generate and inspect the migration.
- [ ] Define TypeBox schemas for create, update, list, detail, and response contracts.
- [ ] Validate paths and supported methods.
- [ ] Validate status-code range.
- [ ] Validate response headers and reject unsafe header names/values.
- [ ] Validate JSON response body.
- [ ] Validate delay bounds and prevent unreasonable delays.
- [ ] Implement CRUD services.
- [ ] Implement CRUD routes.
- [ ] Enforce workspace ownership for every operation.
- [ ] Handle duplicate method/path definitions.
- [ ] Support enabling and disabling mocks.
- [ ] Add unit and integration tests.

### MVP boundaries

- Static JSON response bodies only.
- No arbitrary JavaScript execution.
- No response templating.
- No sequential response scenarios.
- No conditional response rules.
- No proxying to upstream services.

### Tests and acceptance criteria

- [ ] Full mock CRUD works.
- [ ] Duplicate method/path definitions are rejected.
- [ ] Invalid methods, paths, status codes, headers, bodies, and delays are rejected.
- [ ] Disabled mocks remain stored but are not served by the runtime.
- [ ] Users cannot access mocks belonging to another user's workspace.
- [ ] Parent workspace ownership is checked for nested mock operations.

**Exit criteria:** A user can configure and maintain static mock responses entirely through the management API.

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

- [ ] Create a dedicated runtime feature.
- [ ] Define runtime request/response contracts.
- [ ] Implement workspace lookup by slug.
- [ ] Implement private workspace credential verification.
- [ ] Implement public workspace access.
- [ ] Implement request method/path extraction.
- [ ] Implement exact path matching.
- [ ] Implement dynamic route parameters.
- [ ] Define and test static-route precedence over dynamic routes.
- [ ] Ensure matching is scoped to the resolved workspace.
- [ ] Ignore disabled mocks.
- [ ] Apply configured delay safely.
- [ ] Construct the HTTP response from configured status, headers, and JSON body.
- [ ] Define behavior for unknown workspace, unauthorized request, and unmatched mock.
- [ ] Add runtime unit and integration tests.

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

- [ ] Exact path matching works.
- [ ] Dynamic path parameters work.
- [ ] Static routes take precedence over dynamic routes.
- [ ] HTTP methods are matched correctly.
- [ ] Matching never crosses workspace boundaries.
- [ ] Disabled mocks are not served.
- [ ] Unknown workspaces return the documented error.
- [ ] Unmatched requests return the documented error.
- [ ] Private workspaces reject missing and invalid runtime credentials.
- [ ] Public workspaces accept requests without runtime credentials.
- [ ] Management API keys are rejected as runtime credentials.
- [ ] Configured status, headers, JSON body, and delay are respected.

**Exit criteria:** A consuming application can call a workspace runtime URL and receive its configured mock response under the correct access policy.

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

- [ ] Define the Drizzle schema and migration.
- [ ] Decide which outcomes are logged, including unmatched and unauthorized runtime requests.
- [ ] Implement request timing.
- [ ] Record successful mock responses.
- [ ] Record unmatched requests.
- [ ] Record safe metadata for authentication failures.
- [ ] Ensure logging never stores credentials or sensitive headers.
- [ ] Add pagination.
- [ ] Add filters for method, status, and date range.
- [ ] Enforce workspace ownership on log reads.
- [ ] Add indexes for common filters and ordering.
- [ ] Define a retention/deletion strategy.
- [ ] Add tests for logging, filtering, pagination, and ownership.

**Exit criteria:** Workspace owners can inspect their request history without exposing secrets or another user's traffic.

---

## Phase 9 — Hardening, documentation, and MVP release

**Goal:** Make the MVP safe to deploy, understandable to consume, and maintainable.

### Security and reliability

- [ ] Review authentication and authorization boundaries.
- [ ] Verify ownership checks on every management resource.
- [ ] Verify API-key expiration, revocation, and per-key rate limiting.
- [ ] Add runtime rate limiting as a separate policy from management API key limits.
- [ ] Apply request-body size limits.
- [ ] Review CORS configuration.
- [ ] Review response-header validation.
- [ ] Redact secrets from logs and errors.
- [ ] Ensure error responses do not expose stack traces or SQL details.
- [ ] Review database constraints, indexes, and transactions.
- [ ] Review workspace deletion and child-resource cleanup behavior.
- [ ] Test migration behavior from a clean database.
- [ ] Test graceful shutdown and resource cleanup.
- [ ] Review production environment configuration.

### Testing

- [ ] Run the complete unit and integration test suite.
- [ ] Add tests for any uncovered authorization boundaries.
- [ ] Test all management CRUD endpoints.
- [ ] Test runtime matching and access modes.
- [ ] Test API-key revocation and rate limits.
- [ ] Test database migration from an empty database.
- [ ] Run load tests with k6.
- [ ] Document any known limitations and test gaps.

### API documentation

- [ ] Ensure OpenAPI includes the Fauxpoint management endpoints.
- [ ] Document Better Auth authentication routes and flows.
- [ ] Document API-key creation and use.
- [ ] Document workspace creation and access modes.
- [ ] Document mock configuration and supported matching behavior.
- [ ] Document runtime URLs and private workspace credentials.
- [ ] Document request logs and pagination.
- [ ] Document error response codes.
- [ ] Include curl examples for common workflows.

### Deployment

- [ ] Define production environment variables and validation.
- [ ] Deploy PostgreSQL with backups.
- [ ] Define a safe migration deployment procedure.
- [ ] Configure HTTPS and reverse proxy behavior.
- [ ] Configure production logging and monitoring.
- [ ] Configure health checks.
- [ ] Verify graceful shutdown.
- [ ] Run production smoke tests.
- [ ] Document backup and recovery procedures.

**Exit criteria:** The documented MVP can be deployed, configured, monitored, and consumed by an external application.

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
│   └── api-key.ts
└── routes/
    ├── api-keys/
    │   ├── index.ts
    │   ├── service.ts
    │   └── model.ts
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
├── auth.test.ts
├── api-keys.test.ts
├── workspaces.test.ts
├── mocks.test.ts
├── runtime.test.ts
└── logs.test.ts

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
