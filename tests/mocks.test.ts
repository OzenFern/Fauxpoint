import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Elysia } from "elysia";
import type { TestHelpers } from "better-auth/plugins";
import { db } from "@db/index.ts";
import { workspaces } from "@db/schema/workspaces.ts";
import { errorHandler } from "@/plugins/error-handler.ts";
import mocks from "@/routes/mocks/index.ts";
import {
  cleanupTestUsers,
  createApiClient,
  createRunId,
  createTestAuth,
  createTestUser,
  getTestHelpers,
} from "./helpers.ts";

const RUN_ID = createRunId("mock");

const testAuth = createTestAuth();

const app = new Elysia()
  .onError(errorHandler)
  .group("/api/v1", (api) => api.use(mocks));

const api = createApiClient(app);

let test: TestHelpers;

beforeAll(async () => {
  test = await getTestHelpers(testAuth);
});

afterAll(async () => {
  await cleanupTestUsers(RUN_ID);
});

const createUser = (name: string) =>
  createTestUser(testAuth, test, RUN_ID, name);

async function createWorkspace(userId: string, name: string) {
  const [workspace] = await db
    .insert(workspaces)
    .values({
      userId,
      name,
      slug: `${name}-${RUN_ID}`.slice(0, 48),
    })
    .returning();

  if (!workspace) throw new Error("Failed to create test workspace");
  return workspace;
}

const mocksPath = (workspaceId: string) => `/workspaces/${workspaceId}/mocks`;

const mockPath = (workspaceId: string, mockId: string) =>
  `${mocksPath(workspaceId)}/${mockId}`;

let mockCounter = 0;
const uniqueMockPath = () => `/mock-${RUN_ID}-${mockCounter++}`;

const createMockPayload = (overrides: Record<string, unknown> = {}) => ({
  method: "GET",
  path: uniqueMockPath(),
  statusCode: 200,
  headers: { "Content-Type": "application/json" },
  body: { ok: true },
  ...overrides,
});

type MockResponseBody = {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  delayMs: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

describe("mocks", () => {
  it("requires authentication", async () => {
    const response = await api(mocksPath(crypto.randomUUID()));
    expect(response.status).toBe(401);
  });

  it("rejects session-cookie auth on the management API", async () => {
    const { cookie } = await createUser("cookie-user");

    const response = await api(mocksPath(crypto.randomUUID()), { cookie });

    expect(response.status).toBe(401);
  });

  it("creates, lists, gets, updates, and deletes a mock", async () => {
    const { user, apiKey } = await createUser("crud");
    const workspace = await createWorkspace(user.id, "crud-ws");

    const created = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({
        path: "/users/:userId",
        statusCode: 201,
        headers: {
          "Content-Type": "application/json",
          "X-Request-Id": "request-1",
        },
        body: { message: "created", tags: ["a", 1, null] },
        delayMs: 25,
      }),
    });

    expect(created.status).toBe(201);
    const mock = (await created.json()) as MockResponseBody;
    expect(mock.method).toBe("GET");
    expect(mock.path).toBe("/users/:userId");
    expect(mock.statusCode).toBe(201);
    expect(mock.headers).toEqual({
      "content-type": "application/json",
      "x-request-id": "request-1",
    });
    expect(mock.body).toEqual({
      message: "created",
      tags: ["a", 1, null],
    });
    expect(mock.delayMs).toBe(25);
    expect(mock.enabled).toBe(true);
    expect(mock).not.toHaveProperty("workspaceId");

    const listed = await api(mocksPath(workspace.id), { apiKey });
    expect(listed.status).toBe(200);
    expect(await listed.json()).toHaveLength(1);

    const fetched = await api(mockPath(workspace.id, mock.id), { apiKey });
    expect(fetched.status).toBe(200);
    expect(((await fetched.json()) as MockResponseBody).path).toBe(
      "/users/:userId",
    );

    const updated = await api(mockPath(workspace.id, mock.id), {
      method: "PATCH",
      apiKey,
      body: {
        statusCode: 202,
        headers: { "X-Updated": "yes" },
        body: { updated: true },
        delayMs: 100,
        enabled: false,
      },
    });
    expect(updated.status).toBe(200);

    const updatedMock = (await updated.json()) as MockResponseBody;
    expect(updatedMock.statusCode).toBe(202);
    expect(updatedMock.headers).toEqual({ "x-updated": "yes" });
    expect(updatedMock.body).toEqual({ updated: true });
    expect(updatedMock.delayMs).toBe(100);
    expect(updatedMock.enabled).toBe(false);
    expect(updatedMock.path).toBe("/users/:userId");

    const partial = await api(mockPath(workspace.id, mock.id), {
      method: "PATCH",
      apiKey,
      body: { path: "/people/:personId" },
    });
    expect(partial.status).toBe(200);
    expect(((await partial.json()) as MockResponseBody).path).toBe(
      "/people/:personId",
    );

    const deleted = await api(mockPath(workspace.id, mock.id), {
      method: "DELETE",
      apiKey,
    });
    expect(deleted.status).toBe(204);

    const gone = await api(mockPath(workspace.id, mock.id), { apiKey });
    expect(gone.status).toBe(404);
    expect(
      ((await gone.json()) as { error: { code: string } }).error.code,
    ).toBe("mock_not_found");
  });

  it("allows the same path for different methods but rejects duplicates", async () => {
    const { user, apiKey } = await createUser("duplicates");
    const workspace = await createWorkspace(user.id, "dup-ws");
    const path = "/shared-route";

    const getMock = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ method: "GET", path }),
    });
    expect(getMock.status).toBe(201);

    const postMock = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ method: "POST", path }),
    });
    expect(postMock.status).toBe(201);

    const duplicate = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ method: "GET", path }),
    });
    expect(duplicate.status).toBe(409);
    expect(
      ((await duplicate.json()) as { error: { code: string } }).error.code,
    ).toBe("mock_route_conflict");

    const otherWorkspace = await createWorkspace(user.id, "dup-ws-2");
    const sameRouteOtherWorkspace = await api(mocksPath(otherWorkspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ method: "GET", path }),
    });
    expect(sameRouteOtherWorkspace.status).toBe(201);
  });

  it("rejects update attempts that collide with another mock", async () => {
    const { user, apiKey } = await createUser("update-conflict");
    const workspace = await createWorkspace(user.id, "update-conflict-ws");

    const first = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ method: "GET", path: "/first" }),
    });
    const second = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ method: "POST", path: "/second" }),
    });

    const firstMock = (await first.json()) as MockResponseBody;
    const secondMock = (await second.json()) as MockResponseBody;

    const conflict = await api(mockPath(workspace.id, secondMock.id), {
      method: "PATCH",
      apiKey,
      body: { method: "GET", path: "/first" },
    });
    expect(conflict.status).toBe(409);
    expect(
      ((await conflict.json()) as { error: { code: string } }).error.code,
    ).toBe("mock_route_conflict");

    const unchanged = await api(mockPath(workspace.id, firstMock.id), {
      apiKey,
    });
    expect(unchanged.status).toBe(200);
  });

  it("rejects invalid methods, paths, status codes, headers, bodies, and delays", async () => {
    const { user, apiKey } = await createUser("validator");
    const workspace = await createWorkspace(user.id, "validator-ws");

    const invalidPayloads: Record<string, unknown>[] = [
      createMockPayload({ method: "get" }),
      createMockPayload({ method: "TRACE" }),
      createMockPayload({ path: "users" }),
      createMockPayload({ path: "/users/" }),
      createMockPayload({ path: "/users//settings" }),
      createMockPayload({ path: "/users/:" }),
      createMockPayload({ path: "/users/:id/:id" }),
      createMockPayload({ path: "/users/bad path" }),
      createMockPayload({ path: "/users?debug=true" }),
      createMockPayload({ path: "/users/100%" }),
      createMockPayload({ statusCode: 99 }),
      createMockPayload({ statusCode: 600 }),
      createMockPayload({ statusCode: 200.5 }),
      createMockPayload({ headers: { "Content-Length": "10" } }),
      createMockPayload({ headers: { "X-Bad\nName": "value" } }),
      createMockPayload({ headers: { "X-Test": "bad\nvalue" } }),
      createMockPayload({
        headers: { "Content-Type": "a", "content-type": "b" },
      }),
      createMockPayload({ delayMs: -1 }),
      createMockPayload({ delayMs: 5001 }),
      createMockPayload({ delayMs: 1.5 }),
    ];

    for (const payload of invalidPayloads) {
      const response = await api(mocksPath(workspace.id), {
        method: "POST",
        apiKey,
        body: payload,
      });
      expect(response.status).toBe(422);
    }

    const missingBodyPayload = createMockPayload() as Record<string, unknown>;
    delete missingBodyPayload.body;
    const missingBody = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey,
      body: missingBodyPayload,
    });
    expect(missingBody.status).toBe(422);
  });

  it("lists only mocks in the requested workspace", async () => {
    const { user, apiKey } = await createUser("lister");
    const firstWorkspace = await createWorkspace(user.id, "list-ws-1");
    const secondWorkspace = await createWorkspace(user.id, "list-ws-2");

    await api(mocksPath(firstWorkspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ path: "/one" }),
    });
    await api(mocksPath(secondWorkspace.id), {
      method: "POST",
      apiKey,
      body: createMockPayload({ path: "/two" }),
    });

    const response = await api(mocksPath(firstWorkspace.id), { apiKey });
    expect(response.status).toBe(200);

    const body = (await response.json()) as MockResponseBody[];
    expect(body).toHaveLength(1);
    expect(body[0]?.path).toBe("/one");
  });

  it("hides mocks and workspaces from other users", async () => {
    const owner = await createUser("mock-owner");
    const intruder = await createUser("mock-intruder");
    const workspace = await createWorkspace(owner.user.id, "hidden-mock-ws");

    const created = await api(mocksPath(workspace.id), {
      method: "POST",
      apiKey: owner.apiKey,
      body: createMockPayload({ path: "/secret" }),
    });
    const mock = (await created.json()) as MockResponseBody;

    const attempts: Array<{
      method: string;
      path: string;
      body?: unknown;
    }> = [
      { method: "GET", path: mocksPath(workspace.id) },
      {
        method: "POST",
        path: mocksPath(workspace.id),
        body: createMockPayload({ path: "/intruder" }),
      },
      { method: "GET", path: mockPath(workspace.id, mock.id) },
      {
        method: "PATCH",
        path: mockPath(workspace.id, mock.id),
        body: { statusCode: 500 },
      },
      { method: "DELETE", path: mockPath(workspace.id, mock.id) },
    ];

    for (const attempt of attempts) {
      const response = await api(attempt.path, {
        method: attempt.method,
        apiKey: intruder.apiKey,
        body: attempt.body,
      });
      expect(response.status).toBe(404);
      expect(
        ((await response.json()) as { error: { code: string } }).error.code,
      ).toBe("workspace_not_found");
    }

    const check = await api(mockPath(workspace.id, mock.id), {
      apiKey: owner.apiKey,
    });
    expect(check.status).toBe(200);
    expect(((await check.json()) as MockResponseBody).path).toBe("/secret");
  });

  it("returns mock_not_found for missing mocks in an owned workspace", async () => {
    const { user, apiKey } = await createUser("missing-mock");
    const workspace = await createWorkspace(user.id, "missing-mock-ws");
    const missingId = crypto.randomUUID();

    const response = await api(mockPath(workspace.id, missingId), { apiKey });
    expect(response.status).toBe(404);
    expect(
      ((await response.json()) as { error: { code: string } }).error.code,
    ).toBe("mock_not_found");
  });
});
