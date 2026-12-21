import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { inArray, like } from "drizzle-orm";
import { Elysia } from "elysia";
import { testUtils } from "better-auth/plugins";
import type { TestHelpers } from "better-auth/plugins";
import { createAuth } from "@/libs/auth.ts";
import { errorHandler } from "@/plugins/error-handler.ts";
import workspaces from "@/routes/workspaces/index.ts";
import { db } from "@db/index.ts";
import {
  apikey as apikeyTable,
  user as userTable,
} from "@db/schema/auth-schema.ts";

const BASE_URL = "http://localhost";
const RUN_ID = `ws-${crypto.randomUUID().slice(0, 8)}`;

const testAuth = createAuth([testUtils()]);

const app = new Elysia()
  .onError(errorHandler)
  .group("/api/v1", (api) => api.use(workspaces));

let test: TestHelpers;

beforeAll(async () => {
  const ctx = await testAuth.$context;
  test = (ctx as unknown as { test: TestHelpers }).test;
});

afterAll(async () => {
  // Workspace rows cascade-delete with their owning user; apikey rows do not.
  const testUsers = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(like(userTable.email, `${RUN_ID}-%`));
  const userIds = testUsers.map((u) => u.id);
  if (userIds.length > 0) {
    await db
      .delete(apikeyTable)
      .where(inArray(apikeyTable.referenceId, userIds));
  }
  await db.delete(userTable).where(like(userTable.email, `${RUN_ID}-%`));
});

async function createUser(name: string) {
  const user = test.createUser({
    email: `${RUN_ID}-${name}@example.test`,
    name,
  });
  await test.saveUser(user);
  const { headers } = await test.login({ userId: user.id });
  const created = await testAuth.api.createApiKey({
    body: { name: `${name}-key`, userId: user.id },
  });
  return {
    user,
    apiKey: created.key,
    cookie: headers.get("cookie") ?? "",
  };
}

function api(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    apiKey?: string;
    cookie?: string;
  } = {},
) {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.apiKey) {
    headers.set("x-api-key", options.apiKey);
  }
  if (options.cookie) {
    headers.set("cookie", options.cookie);
  }

  return app.handle(
    new Request(`${BASE_URL}/api/v1${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
  );
}

const slugFor = (name: string) => `${name}-${RUN_ID}`.slice(0, 40);

type WorkspaceBody = {
  id: string;
  name: string;
  slug: string;
  accessMode: string;
  hasRuntimeCredential: boolean;
  createdAt: string;
  updatedAt: string;
};

describe("workspaces", () => {
  it("requires authentication", async () => {
    const response = await api("/workspaces");
    expect(response.status).toBe(401);
  });

  it("rejects session-cookie auth on the management API", async () => {
    const { cookie } = await createUser("cookie-user");

    const response = await api("/workspaces", { cookie });

    expect(response.status).toBe(401);
  });

  it("creates a workspace that defaults to private", async () => {
    const { apiKey } = await createUser("creator");

    const response = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: { name: "My Workspace", slug: slugFor("alpha") },
    });

    expect(response.status).toBe(201);

    const body = (await response.json()) as WorkspaceBody;
    expect(body.name).toBe("My Workspace");
    expect(body.slug).toBe(slugFor("alpha"));
    expect(body.accessMode).toBe("private");
    expect(body.hasRuntimeCredential).toBe(false);
    expect(body).not.toHaveProperty("runtimeKeyHash");
    expect(body).not.toHaveProperty("userId");
  });

  it("rejects duplicate slugs", async () => {
    const { apiKey } = await createUser("slugger");
    const slug = slugFor("taken");

    const first = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: { name: "First", slug },
    });
    expect(first.status).toBe(201);

    const second = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: { name: "Second", slug },
    });
    expect(second.status).toBe(409);

    const body = (await second.json()) as { error: { code: string } };
    expect(body.error.code).toBe("workspace_slug_conflict");
  });

  it("rejects slugs across different users", async () => {
    const first = await createUser("owner-a");
    const second = await createUser("owner-b");
    const slug = slugFor("shared");

    const created = await api("/workspaces", {
      method: "POST",
      apiKey: first.apiKey,
      body: { name: "A", slug },
    });
    expect(created.status).toBe(201);

    const conflict = await api("/workspaces", {
      method: "POST",
      apiKey: second.apiKey,
      body: { name: "B", slug },
    });
    expect(conflict.status).toBe(409);
  });

  it("rejects invalid slugs and access modes", async () => {
    const { apiKey } = await createUser("validator");

    const badSlug = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: { name: "Bad", slug: "Invalid Slug!" },
    });
    expect(badSlug.status).toBe(422);

    const badAccess = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: { name: "Bad", slug: slugFor("valid-slug"), accessMode: "secret" },
    });
    expect(badAccess.status).toBe(422);

    const badUpdate = await api(`/workspaces/${crypto.randomUUID()}`, {
      method: "PATCH",
      apiKey,
      body: { accessMode: "secret" },
    });
    expect(badUpdate.status).toBe(422);
  });

  it("accepts an explicit access mode on create", async () => {
    const { apiKey } = await createUser("public-creator");

    const response = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: {
        name: "Public",
        slug: slugFor("public-ws"),
        accessMode: "public",
      },
    });

    expect(response.status).toBe(201);
    expect(((await response.json()) as WorkspaceBody).accessMode).toBe(
      "public",
    );
  });

  it("lists only the authenticated user's workspaces", async () => {
    const first = await createUser("lister-a");
    const second = await createUser("lister-b");

    await api("/workspaces", {
      method: "POST",
      apiKey: first.apiKey,
      body: { name: "A1", slug: slugFor("list-a1") },
    });
    await api("/workspaces", {
      method: "POST",
      apiKey: first.apiKey,
      body: { name: "A2", slug: slugFor("list-a2") },
    });
    await api("/workspaces", {
      method: "POST",
      apiKey: second.apiKey,
      body: { name: "B1", slug: slugFor("list-b1") },
    });

    const response = await api("/workspaces", { apiKey: first.apiKey });
    expect(response.status).toBe(200);

    const body = (await response.json()) as WorkspaceBody[];
    expect(body).toHaveLength(2);
    expect(body.every((w) => w.slug.startsWith("list-a"))).toBe(true);
  });

  it("retrieves, updates, and deletes a workspace", async () => {
    const { apiKey } = await createUser("crud");

    const created = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: { name: "Crud", slug: slugFor("crud") },
    });
    const workspace = (await created.json()) as WorkspaceBody;

    const fetched = await api(`/workspaces/${workspace.id}`, { apiKey });
    expect(fetched.status).toBe(200);
    expect(((await fetched.json()) as WorkspaceBody).name).toBe("Crud");

    const updated = await api(`/workspaces/${workspace.id}`, {
      method: "PATCH",
      apiKey,
      body: { name: "Renamed", accessMode: "public" },
    });
    expect(updated.status).toBe(200);

    const updatedBody = (await updated.json()) as WorkspaceBody;
    expect(updatedBody.name).toBe("Renamed");
    expect(updatedBody.accessMode).toBe("public");

    const slugOnly = await api(`/workspaces/${workspace.id}`, {
      method: "PATCH",
      apiKey,
      body: { slug: slugFor("crud-renamed") },
    });
    expect(slugOnly.status).toBe(200);

    const afterSlugOnly = (await (
      await api(`/workspaces/${workspace.id}`, { apiKey })
    ).json()) as WorkspaceBody;
    expect(afterSlugOnly.name).toBe("Renamed");
    expect(afterSlugOnly.accessMode).toBe("public");
    expect(afterSlugOnly.slug).toBe(slugFor("crud-renamed"));

    const deleted = await api(`/workspaces/${workspace.id}`, {
      method: "DELETE",
      apiKey,
    });
    expect(deleted.status).toBe(204);

    const gone = await api(`/workspaces/${workspace.id}`, { apiKey });
    expect(gone.status).toBe(404);
  });

  it("hides workspaces from other users", async () => {
    const owner = await createUser("hidden-owner");
    const intruder = await createUser("hidden-intruder");

    const created = await api("/workspaces", {
      method: "POST",
      apiKey: owner.apiKey,
      body: { name: "Secret", slug: slugFor("hidden") },
    });
    const workspace = (await created.json()) as WorkspaceBody;

    for (const [method, path] of [
      ["GET", `/workspaces/${workspace.id}`],
      ["PATCH", `/workspaces/${workspace.id}`],
      ["DELETE", `/workspaces/${workspace.id}`],
      ["POST", `/workspaces/${workspace.id}/runtime-credentials`],
    ] as const) {
      const response = await api(path, {
        method,
        apiKey: intruder.apiKey,
        body: method === "PATCH" ? { name: "pwned" } : undefined,
      });
      expect(response.status).toBe(404);
    }

    // The workspace is untouched.
    const check = await api(`/workspaces/${workspace.id}`, {
      apiKey: owner.apiKey,
    });
    expect(check.status).toBe(200);
    expect(((await check.json()) as WorkspaceBody).name).toBe("Secret");
  });

  it("returns 404 for unknown workspace ids", async () => {
    const { apiKey } = await createUser("missing");
    const id = crypto.randomUUID();

    expect((await api(`/workspaces/${id}`, { apiKey })).status).toBe(404);
    expect(
      (
        await api(`/workspaces/${id}`, {
          method: "PATCH",
          apiKey,
          body: { name: "x" },
        })
      ).status,
    ).toBe(404);
    expect(
      (await api(`/workspaces/${id}`, { method: "DELETE", apiKey })).status,
    ).toBe(404);
    expect(
      (
        await api(`/workspaces/${id}/runtime-credentials`, {
          method: "POST",
          apiKey,
        })
      ).status,
    ).toBe(404);
  });

  it("issues a runtime credential once and rotates it", async () => {
    const { apiKey } = await createUser("credentialed");

    const created = await api("/workspaces", {
      method: "POST",
      apiKey,
      body: { name: "Creds", slug: slugFor("creds") },
    });
    const workspace = (await created.json()) as WorkspaceBody;

    const first = await api(`/workspaces/${workspace.id}/runtime-credentials`, {
      method: "POST",
      apiKey,
    });
    expect(first.status).toBe(201);

    const firstBody = (await first.json()) as { credential: string };
    expect(firstBody.credential).toStartWith("fp_rt_");
    expect(Object.keys(firstBody)).toEqual(["credential"]);

    const afterFirst = await api(`/workspaces/${workspace.id}`, { apiKey });
    expect(
      ((await afterFirst.json()) as WorkspaceBody).hasRuntimeCredential,
    ).toBe(true);

    const second = await api(
      `/workspaces/${workspace.id}/runtime-credentials`,
      {
        method: "POST",
        apiKey,
      },
    );
    const secondBody = (await second.json()) as { credential: string };
    expect(secondBody.credential).not.toBe(firstBody.credential);
  });
});
