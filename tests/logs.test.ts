import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Elysia } from "elysia";
import type { TestHelpers } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "@db/index.ts";
import { mocks } from "@db/schema/mocks.ts";
import { requestLogs } from "@db/schema/request-logs.ts";
import { workspaces } from "@db/schema/workspaces.ts";
import { errorHandler } from "@/plugins/error-handler.ts";
import logs from "@/routes/logs/index.ts";
import runtime from "@/routes/runtime/index.ts";
import { rotateRuntimeCredential } from "@/routes/workspaces/service.ts";
import {
  cleanupTestUsers,
  createApiClient,
  createRunId,
  createTestAuth,
  createTestMock,
  createTestUser,
  createTestWorkspace,
  getTestHelpers,
  TEST_BASE_URL,
} from "./helpers.ts";

const RUN_ID = createRunId("logs");

const testAuth = createTestAuth();

const app = new Elysia()
  .onError(errorHandler)
  .use(runtime)
  .group("/api/v1", (api) => api.use(logs));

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

const createWorkspace = (
  userId: string,
  name: string,
  accessMode: "private" | "public" = "public",
) => createTestWorkspace({ userId, name, accessMode });

const runtimeRequest = (
  slug: string,
  path: string,
  options: { method?: string; headers?: Record<string, string> } = {},
) =>
  app.handle(
    new Request(`${TEST_BASE_URL}/m/${slug}${path}`, {
      method: options.method ?? "GET",
      headers: options.headers,
    }),
  );

const logsPath = (workspaceId: string) => `/workspaces/${workspaceId}/logs`;

const logPath = (workspaceId: string, logId: string) =>
  `${logsPath(workspaceId)}/${logId}`;

type LogListBody = {
  logs: {
    id: string;
    mockId: string | null;
    method: string;
    path: string;
    statusCode: number;
    responseTimeMs: number;
    createdAt: string;
  }[];
  nextCursor: string | null;
};

const listLogs = async (workspaceId: string, apiKey: string, qs = "") => {
  const response = await api(logsPath(workspaceId) + qs, { apiKey });
  return { response, body: (await response.json()) as LogListBody };
};

describe("request logs", () => {
  it("requires an API key", async () => {
    const { user } = await createUser("logs-auth");
    const workspace = await createWorkspace(user.id, "logs-auth-ws");

    const response = await api(logsPath(workspace.id));
    expect(response.status).toBe(401);
  });

  it("returns an empty list for a workspace with no traffic", async () => {
    const { user, apiKey } = await createUser("logs-empty");
    const workspace = await createWorkspace(user.id, "logs-empty-ws");

    const { response, body } = await listLogs(workspace.id, apiKey);
    expect(response.status).toBe(200);
    expect(body).toEqual({ logs: [], nextCursor: null });
  });

  it("records a served mock with its mock id and status", async () => {
    const { user, apiKey } = await createUser("logs-hit");
    const workspace = await createWorkspace(user.id, "logs-hit-ws");
    const mock = await createTestMock(workspace.id, {
      path: `/hit-${RUN_ID}`,
      statusCode: 201,
    });

    const served = await runtimeRequest(workspace.slug, `/hit-${RUN_ID}`);
    expect(served.status).toBe(201);

    const { response, body } = await listLogs(workspace.id, apiKey);
    expect(response.status).toBe(200);
    expect(body.logs).toHaveLength(1);

    const entry = body.logs[0]!;
    expect(entry.mockId).toBe(mock.id);
    expect(entry.method).toBe("GET");
    expect(entry.path).toBe(`/hit-${RUN_ID}`);
    expect(entry.statusCode).toBe(201);
    expect(entry.responseTimeMs).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(entry.createdAt))).toBe(false);
    expect(body.nextCursor).toBeNull();
  });

  it("records unmatched requests with a null mock id", async () => {
    const { user, apiKey } = await createUser("logs-miss");
    const workspace = await createWorkspace(user.id, "logs-miss-ws");

    const missed = await runtimeRequest(workspace.slug, "/no-such-mock");
    expect(missed.status).toBe(404);

    const { body } = await listLogs(workspace.id, apiKey);
    expect(body.logs).toHaveLength(1);
    expect(body.logs[0]!.mockId).toBeNull();
    expect(body.logs[0]!.statusCode).toBe(404);
  });

  it("records unauthorized private-workspace requests", async () => {
    const { user, apiKey } = await createUser("logs-private");
    const workspace = await createWorkspace(
      user.id,
      "logs-private-ws",
      "private",
    );
    await createTestMock(workspace.id, { path: `/priv-${RUN_ID}` });
    const { credential } = await rotateRuntimeCredential(user.id, workspace.id);

    const denied = await runtimeRequest(workspace.slug, `/priv-${RUN_ID}`);
    expect(denied.status).toBe(401);

    const allowed = await runtimeRequest(workspace.slug, `/priv-${RUN_ID}`, {
      headers: { "x-runtime-key": credential },
    });
    expect(allowed.status).toBe(200);

    const { body } = await listLogs(workspace.id, apiKey);
    expect(body.logs).toHaveLength(2);
    // Newest first: the authorized hit precedes the denied attempt.
    expect(body.logs[0]!.statusCode).toBe(200);
    expect(body.logs[0]!.mockId).not.toBeNull();
    expect(body.logs[1]!.statusCode).toBe(401);
    expect(body.logs[1]!.mockId).toBeNull();
  });

  it("does not record requests for unknown workspaces", async () => {
    const { user, apiKey } = await createUser("logs-unknown");
    const workspace = await createWorkspace(user.id, "logs-unknown-ws");

    const missing = await runtimeRequest("no-such-slug-xyz", "/anything");
    expect(missing.status).toBe(404);

    const { body } = await listLogs(workspace.id, apiKey);
    expect(body.logs).toHaveLength(0);
  });

  it("orders entries newest first", async () => {
    const { user, apiKey } = await createUser("logs-order");
    const workspace = await createWorkspace(user.id, "logs-order-ws");
    await createTestMock(workspace.id, { path: `/order-${RUN_ID}` });

    await runtimeRequest(workspace.slug, `/order-${RUN_ID}`);
    await runtimeRequest(workspace.slug, "/missing-a");
    await runtimeRequest(workspace.slug, "/missing-b");

    const { body } = await listLogs(workspace.id, apiKey);
    expect(body.logs).toHaveLength(3);
    expect(body.logs.map((l) => l.path)).toEqual([
      "/missing-b",
      "/missing-a",
      `/order-${RUN_ID}`,
    ]);
  });

  it("filters by method, status, and date range", async () => {
    const { user, apiKey } = await createUser("logs-filter");
    const workspace = await createWorkspace(user.id, "logs-filter-ws");
    await createTestMock(workspace.id, {
      method: "POST",
      path: `/filter-${RUN_ID}`,
      statusCode: 202,
    });

    await runtimeRequest(workspace.slug, `/filter-${RUN_ID}`, {
      method: "POST",
    });
    await runtimeRequest(workspace.slug, "/filter-miss");

    const byMethod = await listLogs(workspace.id, apiKey, "?method=POST");
    expect(byMethod.body.logs).toHaveLength(1);
    expect(byMethod.body.logs[0]!.method).toBe("POST");
    expect(byMethod.body.logs[0]!.statusCode).toBe(202);

    const byStatus = await listLogs(workspace.id, apiKey, "?status=404");
    expect(byStatus.body.logs).toHaveLength(1);
    expect(byStatus.body.logs[0]!.path).toBe("/filter-miss");

    const future = new Date(Date.now() + 60_000).toISOString();
    const byFrom = await listLogs(workspace.id, apiKey, `?from=${future}`);
    expect(byFrom.body.logs).toHaveLength(0);

    const past = new Date(Date.now() - 60_000).toISOString();
    const byTo = await listLogs(
      workspace.id,
      apiKey,
      `?from=${past}&to=${future}`,
    );
    expect(byTo.body.logs).toHaveLength(2);
  });

  it("paginates with a cursor", async () => {
    const { user, apiKey } = await createUser("logs-page");
    const workspace = await createWorkspace(user.id, "logs-page-ws");
    await createTestMock(workspace.id, { path: `/page-${RUN_ID}` });

    for (let i = 0; i < 3; i++) {
      await runtimeRequest(workspace.slug, `/page-${RUN_ID}`);
    }

    const first = await listLogs(workspace.id, apiKey, "?limit=2");
    expect(first.response.status).toBe(200);
    expect(first.body.logs).toHaveLength(2);
    expect(first.body.nextCursor).not.toBeNull();

    const second = await listLogs(
      workspace.id,
      apiKey,
      `?limit=2&cursor=${first.body.nextCursor}`,
    );
    expect(second.body.logs).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();

    const allIds = [
      ...first.body.logs.map((l) => l.id),
      ...second.body.logs.map((l) => l.id),
    ];
    expect(new Set(allIds).size).toBe(3);
  });

  it("retrieves a single log entry", async () => {
    const { user, apiKey } = await createUser("logs-get");
    const workspace = await createWorkspace(user.id, "logs-get-ws");
    await createTestMock(workspace.id, { path: `/get-${RUN_ID}` });

    await runtimeRequest(workspace.slug, `/get-${RUN_ID}`);

    const { body: list } = await listLogs(workspace.id, apiKey);
    const entry = list.logs[0]!;

    const response = await api(logPath(workspace.id, entry.id), { apiKey });
    expect(response.status).toBe(200);
    const detail = (await response.json()) as LogListBody["logs"][number];
    expect(detail).toEqual(entry);
  });

  it("returns 404 for unknown or cross-workspace log ids", async () => {
    const { user, apiKey } = await createUser("logs-404");
    const workspace = await createWorkspace(user.id, "logs-404-ws");
    const other = await createWorkspace(user.id, "logs-404-other");
    await createTestMock(workspace.id, { path: `/x-${RUN_ID}` });
    await runtimeRequest(workspace.slug, `/x-${RUN_ID}`);

    const { body: list } = await listLogs(workspace.id, apiKey);
    const entry = list.logs[0]!;

    const wrongWorkspace = await api(logPath(other.id, entry.id), { apiKey });
    expect(wrongWorkspace.status).toBe(404);

    const missing = await api(logPath(workspace.id, "999999999"), { apiKey });
    expect(missing.status).toBe(404);

    const malformed = await api(logPath(workspace.id, "abc"), { apiKey });
    expect(malformed.status).toBe(422);
  });

  it("does not expose logs across users", async () => {
    const owner = await createUser("logs-owner");
    const intruder = await createUser("logs-intruder");
    const workspace = await createWorkspace(owner.user.id, "logs-own-ws");
    await createTestMock(workspace.id, { path: `/own-${RUN_ID}` });
    await runtimeRequest(workspace.slug, `/own-${RUN_ID}`);

    const { body: ownerList } = await listLogs(workspace.id, owner.apiKey);
    expect(ownerList.logs).toHaveLength(1);

    const deniedList = await api(logsPath(workspace.id), {
      apiKey: intruder.apiKey,
    });
    expect(deniedList.status).toBe(404);

    const deniedGet = await api(logPath(workspace.id, ownerList.logs[0]!.id), {
      apiKey: intruder.apiKey,
    });
    expect(deniedGet.status).toBe(404);
  });

  it("nulls the mock id when the matched mock is deleted", async () => {
    const { user, apiKey } = await createUser("logs-delete");
    const workspace = await createWorkspace(user.id, "logs-delete-ws");
    const mock = await createTestMock(workspace.id, {
      path: `/del-${RUN_ID}`,
    });

    await runtimeRequest(workspace.slug, `/del-${RUN_ID}`);
    await db.delete(mocks).where(eq(mocks.id, mock.id));

    const { body } = await listLogs(workspace.id, apiKey);
    expect(body.logs).toHaveLength(1);
    expect(body.logs[0]!.mockId).toBeNull();
  });

  it("deletes log entries with the workspace", async () => {
    const { user } = await createUser("logs-cascade");
    const workspace = await createWorkspace(user.id, "logs-cascade-ws");
    await createTestMock(workspace.id, { path: `/cascade-${RUN_ID}` });
    await runtimeRequest(workspace.slug, `/cascade-${RUN_ID}`);

    await db.delete(workspaces).where(eq(workspaces.id, workspace.id));

    const remaining = await db
      .select({ id: requestLogs.id })
      .from(requestLogs)
      .where(eq(requestLogs.workspaceId, workspace.id));
    expect(remaining).toHaveLength(0);
  });
});
