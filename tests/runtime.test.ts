import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Elysia } from "elysia";
import type { TestHelpers } from "better-auth/plugins";
import { db } from "@db/index.ts";
import { mocks } from "@db/schema/mocks.ts";
import { workspaces } from "@db/schema/workspaces.ts";
import { errorHandler } from "@/plugins/error-handler.ts";
import runtime from "@/routes/runtime/index.ts";
import { rotateRuntimeCredential } from "@/routes/workspaces/service.ts";
import {
  cleanupTestUsers,
  createRunId,
  createTestAuth,
  createTestUser,
  getTestHelpers,
  TEST_BASE_URL,
} from "./helpers.ts";

const RUN_ID = createRunId("runtime");

const testAuth = createTestAuth();

const app = new Elysia().onError(errorHandler).use(runtime);

let test: TestHelpers;

beforeAll(async () => {
  test = await getTestHelpers(testAuth);
});

afterAll(async () => {
  await cleanupTestUsers(RUN_ID);
});

const createUser = (name: string) =>
  createTestUser(testAuth, test, RUN_ID, name);

type WorkspaceSeed = {
  userId: string;
  name: string;
  slug: string;
  accessMode?: "private" | "public";
};

async function createWorkspace(seed: WorkspaceSeed) {
  const [workspace] = await db
    .insert(workspaces)
    .values({
      userId: seed.userId,
      name: seed.name,
      slug: seed.slug,
      accessMode: seed.accessMode ?? "private",
    })
    .returning();

  if (!workspace) throw new Error("Failed to create test workspace");
  return workspace;
}

let mockCounter = 0;

async function createMock(
  workspaceId: string,
  overrides: Partial<typeof mocks.$inferInsert> = {},
) {
  const [mock] = await db
    .insert(mocks)
    .values({
      workspaceId,
      method: "GET",
      path: `/rt-${RUN_ID}-${mockCounter++}`,
      statusCode: 200,
      headers: {},
      body: { ok: true },
      delayMs: 0,
      enabled: true,
      ...overrides,
    })
    .returning();

  if (!mock) throw new Error("Failed to create test mock");
  return mock;
}

const runtimeRequest = (
  path: string,
  options: { method?: string; headers?: Record<string, string> } = {},
) =>
  app.handle(
    new Request(`${TEST_BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers: options.headers,
    }),
  );

const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

describe("runtime", () => {
  it("serves a configured mock from a public workspace", async () => {
    const { user } = await createUser("public-owner");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "public-ws",
      slug: `pub-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, {
      path: "/users/:userId",
      statusCode: 201,
      headers: { "content-type": "application/json", "x-mock": "yes" },
      body: { user: "ada" },
    });

    const response = await runtimeRequest(`/m/${workspace.slug}/users/42`);

    expect(response.status).toBe(201);
    expect(response.headers.get("x-mock")).toBe("yes");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ user: "ada" });
  });

  it("serves the root mock at /m/<slug> and /m/<slug>/", async () => {
    const { user } = await createUser("root-owner");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "root-ws",
      slug: `root-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, { path: "/", body: { root: true } });

    for (const path of [`/m/${workspace.slug}`, `/m/${workspace.slug}/`]) {
      const response = await runtimeRequest(path);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ root: true });
    }
  });

  it("prefers static routes over dynamic routes and matches methods", async () => {
    const { user } = await createUser("precedence");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "precedence-ws",
      slug: `prec-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, {
      path: "/users/:userId",
      body: { kind: "dynamic" },
    });
    await createMock(workspace.id, {
      path: "/users/new",
      body: { kind: "static" },
    });
    await createMock(workspace.id, {
      method: "POST",
      path: "/submit",
      body: { kind: "post" },
    });

    const staticResponse = await runtimeRequest(
      `/m/${workspace.slug}/users/new`,
    );
    expect(await staticResponse.json()).toEqual({ kind: "static" });

    const dynamicResponse = await runtimeRequest(
      `/m/${workspace.slug}/users/123`,
    );
    expect(await dynamicResponse.json()).toEqual({ kind: "dynamic" });

    const wrongMethod = await runtimeRequest(`/m/${workspace.slug}/submit`);
    expect(wrongMethod.status).toBe(404);
    expect(await errorCode(wrongMethod)).toBe("mock_not_found");

    const postResponse = await runtimeRequest(`/m/${workspace.slug}/submit`, {
      method: "POST",
    });
    expect(await postResponse.json()).toEqual({ kind: "post" });
  });

  it("scopes matching to the resolved workspace", async () => {
    const { user } = await createUser("scoped");
    const first = await createWorkspace({
      userId: user.id,
      name: "scope-a",
      slug: `scope-a-${RUN_ID}`,
      accessMode: "public",
    });
    const second = await createWorkspace({
      userId: user.id,
      name: "scope-b",
      slug: `scope-b-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(first.id, { path: "/same", body: { ws: "a" } });
    await createMock(second.id, { path: "/same", body: { ws: "b" } });

    const responseA = await runtimeRequest(`/m/${first.slug}/same`);
    const responseB = await runtimeRequest(`/m/${second.slug}/same`);

    expect(await responseA.json()).toEqual({ ws: "a" });
    expect(await responseB.json()).toEqual({ ws: "b" });
  });

  it("ignores disabled mocks", async () => {
    const { user } = await createUser("disabled");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "disabled-ws",
      slug: `disabled-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, {
      path: "/off",
      enabled: false,
      body: { served: true },
    });

    const response = await runtimeRequest(`/m/${workspace.slug}/off`);
    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe("mock_not_found");
  });

  it("returns workspace_not_found for unknown slugs", async () => {
    const response = await runtimeRequest(`/m/no-such-${RUN_ID}/anything`);
    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe("workspace_not_found");
  });

  it("returns mock_not_found for unmatched paths", async () => {
    const { user } = await createUser("unmatched");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "unmatched-ws",
      slug: `unmatched-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, { path: "/exists" });

    const response = await runtimeRequest(`/m/${workspace.slug}/missing`);
    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe("mock_not_found");
  });

  it("rejects private workspaces without a runtime credential", async () => {
    const { user } = await createUser("private-owner");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "private-ws",
      slug: `private-${RUN_ID}`,
    });
    await rotateRuntimeCredential(user.id, workspace.id);

    await createMock(workspace.id, { path: "/secret", body: { ok: 1 } });

    const missing = await runtimeRequest(`/m/${workspace.slug}/secret`);
    expect(missing.status).toBe(401);
    expect(await errorCode(missing)).toBe("unauthorized");

    const invalid = await runtimeRequest(`/m/${workspace.slug}/secret`, {
      headers: { "x-runtime-key": "fp_rt_wrong" },
    });
    expect(invalid.status).toBe(401);
  });

  it("rejects management API keys as runtime credentials", async () => {
    const { user, apiKey } = await createUser("key-confusion");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "key-confusion-ws",
      slug: `keyconf-${RUN_ID}`,
    });
    await rotateRuntimeCredential(user.id, workspace.id);

    await createMock(workspace.id, { path: "/data" });

    const response = await runtimeRequest(`/m/${workspace.slug}/data`, {
      headers: { "x-runtime-key": apiKey },
      method: "GET",
    });

    expect(response.status).toBe(401);
    expect(await errorCode(response)).toBe("unauthorized");
  });

  it("serves private workspaces with a valid runtime credential", async () => {
    const { user } = await createUser("private-ok");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "private-ok-ws",
      slug: `private-ok-${RUN_ID}`,
    });
    const { credential } = await rotateRuntimeCredential(user.id, workspace.id);

    await createMock(workspace.id, {
      path: "/secret",
      body: { secret: true },
    });

    const response = await runtimeRequest(`/m/${workspace.slug}/secret`, {
      headers: { "x-runtime-key": credential },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ secret: true });
  });

  it("does not require a credential for public workspaces even when sent", async () => {
    const { user } = await createUser("public-cred");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "public-cred-ws",
      slug: `public-cred-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, { path: "/open", body: { open: true } });

    const response = await runtimeRequest(`/m/${workspace.slug}/open`, {
      headers: { "x-runtime-key": "fp_rt_irrelevant" },
    });

    expect(response.status).toBe(200);
  });

  it("applies the configured delay", async () => {
    const { user } = await createUser("delay");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "delay-ws",
      slug: `delay-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, {
      path: "/slow",
      delayMs: 80,
      body: { slow: true },
    });
    await createMock(workspace.id, { path: "/fast", body: { fast: true } });

    const slowStart = performance.now();
    const slow = await runtimeRequest(`/m/${workspace.slug}/slow`);
    const slowElapsed = performance.now() - slowStart;
    expect(slowElapsed).toBeGreaterThanOrEqual(80);
    expect(await slow.json()).toEqual({ slow: true });

    const fastStart = performance.now();
    await runtimeRequest(`/m/${workspace.slug}/fast`);
    const fastElapsed = performance.now() - fastStart;
    expect(fastElapsed).toBeLessThan(60);
  });

  it("serializes non-object JSON bodies and omits bodies for 204", async () => {
    const { user } = await createUser("body-shapes");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "body-shapes-ws",
      slug: `bodyshapes-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, {
      path: "/string",
      body: "plain-string",
    });
    await createMock(workspace.id, {
      path: "/empty",
      statusCode: 204,
      body: { ignored: true },
    });

    const stringResponse = await runtimeRequest(`/m/${workspace.slug}/string`);
    expect(stringResponse.status).toBe(200);
    expect(await stringResponse.text()).toBe('"plain-string"');

    const emptyResponse = await runtimeRequest(`/m/${workspace.slug}/empty`);
    expect(emptyResponse.status).toBe(204);
    expect(await emptyResponse.text()).toBe("");
  });

  it("defaults content-type to application/json and respects custom headers", async () => {
    const { user } = await createUser("headers");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "headers-ws",
      slug: `headers-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, {
      path: "/default",
      headers: {},
      body: { a: 1 },
    });
    await createMock(workspace.id, {
      path: "/custom",
      headers: { "content-type": "application/vnd.custom+json" },
      body: { a: 1 },
    });

    const defaultResponse = await runtimeRequest(
      `/m/${workspace.slug}/default`,
    );
    expect(defaultResponse.headers.get("content-type")).toContain(
      "application/json",
    );

    const customResponse = await runtimeRequest(`/m/${workspace.slug}/custom`);
    expect(customResponse.headers.get("content-type")).toBe(
      "application/vnd.custom+json",
    );
  });

  it("matches paths regardless of trailing slashes and ignores the query", async () => {
    const { user } = await createUser("normalization");
    const workspace = await createWorkspace({
      userId: user.id,
      name: "norm-ws",
      slug: `norm-${RUN_ID}`,
      accessMode: "public",
    });

    await createMock(workspace.id, { path: "/users", body: { ok: true } });

    const trailing = await runtimeRequest(`/m/${workspace.slug}/users/`);
    expect(trailing.status).toBe(200);

    const query = await runtimeRequest(
      `/m/${workspace.slug}/users?debug=true&page=2`,
    );
    expect(query.status).toBe(200);
  });
});
