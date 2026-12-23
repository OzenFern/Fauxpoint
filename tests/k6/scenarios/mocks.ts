import { check } from "k6";
import exec from "k6/execution";
import {
  apiRequest,
  parseJson,
  requireApiKey,
  requireStatus,
  runtimeRequest,
  uniqueSlug,
} from "../helpers/checks.ts";

export interface MockFixture {
  workspaceId: string;
  slug: string;
  runtimeKey: string;
}

type MockDefinition = {
  method: string;
  path: string;
  statusCode: number;
  headers?: Record<string, string>;
  body?: unknown;
  delayMs?: number;
};

type WorkspaceResponse = { id: string; slug: string };
type RuntimeCredentialResponse = { credential: string };
type MockResponse = { id: string };

const MANAGEMENT_TAGS = { name: "ManagementAPI" };
const RUNTIME_TAGS = { name: "RuntimeMock" };
const AUTH_TAGS = { name: "AuthBoundary" };

// Mocks every test workspace starts with. delayMs stays 0 except where a
// test specifically exercises delay behavior.
const SEED_MOCKS: MockDefinition[] = [
  {
    method: "GET",
    path: "/k6/ping",
    statusCode: 200,
    headers: { "x-k6": "seed" },
    body: { ok: true, service: "fauxpoint" },
    delayMs: 0,
  },
  {
    method: "GET",
    path: "/k6/items/:itemId",
    statusCode: 200,
    body: { item: "stub" },
    delayMs: 0,
  },
];

function createWorkspace(): WorkspaceResponse {
  const res = apiRequest(
    "POST",
    "/workspaces",
    {
      name: "k6 test workspace",
      slug: uniqueSlug(),
      accessMode: "private",
    },
    { tags: MANAGEMENT_TAGS },
  );
  requireStatus(res, 201, "POST /api/v1/workspaces");
  return parseJson<WorkspaceResponse>(res, "POST /api/v1/workspaces");
}

function issueRuntimeCredential(workspaceId: string): string {
  const res = apiRequest(
    "POST",
    `/workspaces/${workspaceId}/runtime-credentials`,
    undefined,
    { tags: MANAGEMENT_TAGS },
  );
  requireStatus(res, 201, "POST runtime-credentials");
  return parseJson<RuntimeCredentialResponse>(res, "POST runtime-credentials")
    .credential;
}

function createMock(workspaceId: string, mock: MockDefinition): MockResponse {
  const res = apiRequest("POST", `/workspaces/${workspaceId}/mocks`, mock, {
    tags: MANAGEMENT_TAGS,
  });
  requireStatus(res, 201, "POST /api/v1/mocks");
  return parseJson<MockResponse>(res, "POST /api/v1/mocks");
}

// Creates a private workspace, issues a runtime credential, and seeds the
// standard mocks. Returns everything teardownMocks() needs.
export function setupMocks(): MockFixture {
  requireApiKey();

  const workspace = createWorkspace();
  const runtimeKey = issueRuntimeCredential(workspace.id);

  for (const mock of SEED_MOCKS) {
    createMock(workspace.id, mock);
  }

  return {
    workspaceId: workspace.id,
    slug: workspace.slug,
    runtimeKey,
  };
}

// Deleting the workspace cascades to its mocks and request logs.
export function teardownMocks(data: MockFixture | null | undefined): void {
  if (!data?.workspaceId) return;

  const res = apiRequest(
    "DELETE",
    `/workspaces/${data.workspaceId}`,
    undefined,
    {
      tags: MANAGEMENT_TAGS,
    },
  );
  requireStatus(res, 204, "DELETE workspace (teardown)");
}

export function runtimeIteration(data: MockFixture): void {
  const path =
    exec.vu.iterationInInstance % 3 === 0 ? "/k6/items/42" : "/k6/ping";
  const res = runtimeRequest(data.slug, path, {
    runtimeKey: data.runtimeKey,
    tags: RUNTIME_TAGS,
  });

  check(res, {
    "runtime mock returns 200": (r) => r.status === 200,
  });
}

export function runMockLifecycle(data: MockFixture): void {
  const path = "/k6/smoke-lifecycle";
  const created = createMock(data.workspaceId, {
    method: "GET",
    path,
    statusCode: 200,
    body: { stage: "created" },
    delayMs: 0,
  });

  let res = runtimeRequest(data.slug, path, {
    runtimeKey: data.runtimeKey,
    tags: RUNTIME_TAGS,
  });
  check(res, {
    "runtime serves created mock": (r) =>
      r.status === 200 && r.json("stage") === "created",
  });

  const updated = apiRequest(
    "PATCH",
    `/workspaces/${data.workspaceId}/mocks/${created.id}`,
    { statusCode: 201, body: { stage: "updated" } },
    { tags: MANAGEMENT_TAGS },
  );
  requireStatus(updated, 200, "PATCH mock");

  res = runtimeRequest(data.slug, path, {
    runtimeKey: data.runtimeKey,
    tags: RUNTIME_TAGS,
  });
  check(res, {
    "runtime serves updated mock": (r) =>
      r.status === 201 && r.json("stage") === "updated",
  });

  const deleted = apiRequest(
    "DELETE",
    `/workspaces/${data.workspaceId}/mocks/${created.id}`,
    undefined,
    { tags: MANAGEMENT_TAGS },
  );
  requireStatus(deleted, 204, "DELETE mock");

  res = runtimeRequest(data.slug, path, {
    runtimeKey: data.runtimeKey,
    tags: RUNTIME_TAGS,
  });
  check(res, {
    "runtime returns 404 after delete": (r) => r.status === 404,
  });

  // Private workspace must reject requests without a runtime credential.
  res = runtimeRequest(data.slug, "/k6/ping", { tags: AUTH_TAGS });
  check(res, {
    "runtime rejects missing credential": (r) => r.status === 401,
  });
}
