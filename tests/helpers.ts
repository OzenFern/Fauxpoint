import { inArray, like } from "drizzle-orm";
import { testUtils } from "better-auth/plugins";
import type { TestHelpers } from "better-auth/plugins";
import { createAuth } from "@/libs/auth.ts";
import { db } from "@db/index.ts";
import {
  apikey as apikeyTable,
  user as userTable,
} from "@db/schema/auth-schema.ts";

export const TEST_BASE_URL = "http://localhost";

export const createRunId = (prefix: string) =>
  `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

export const createTestAuth = () => createAuth([testUtils()]);

export const getTestHelpers = async (
  authInstance: ReturnType<typeof createAuth>,
): Promise<TestHelpers> => {
  const ctx = await authInstance.$context;
  return (ctx as unknown as { test: TestHelpers }).test;
};

export const cleanupTestUsers = async (runId: string): Promise<void> => {
  // Owned resources cascade-delete with their owning user; apikey rows do not.
  const testUsers = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(like(userTable.email, `${runId}-%`));
  const userIds = testUsers.map((user) => user.id);

  if (userIds.length > 0) {
    await db
      .delete(apikeyTable)
      .where(inArray(apikeyTable.referenceId, userIds));
  }

  await db.delete(userTable).where(like(userTable.email, `${runId}-%`));
};

export const createTestUser = async (
  authInstance: ReturnType<typeof createAuth>,
  test: TestHelpers,
  runId: string,
  name: string,
) => {
  const user = test.createUser({
    email: `${runId}-${name}@example.test`,
    name,
  });
  await test.saveUser(user);

  const { headers } = await test.login({ userId: user.id });
  const created = await authInstance.api.createApiKey({
    body: { name: `${name}-key`, userId: user.id },
  });

  return {
    user,
    apiKey: created.key,
    cookie: headers.get("cookie") ?? "",
  };
};

type ApiRequestOptions = {
  method?: string;
  body?: unknown;
  apiKey?: string;
  cookie?: string;
};

export const createApiClient = (app: {
  handle: (request: Request) => Promise<Response>;
}) => {
  return (path: string, options: ApiRequestOptions = {}) => {
    const headers = new Headers({ "content-type": "application/json" });
    if (options.apiKey) {
      headers.set("x-api-key", options.apiKey);
    }
    if (options.cookie) {
      headers.set("cookie", options.cookie);
    }

    return app.handle(
      new Request(`${TEST_BASE_URL}/api/v1${path}`, {
        method: options.method ?? "GET",
        headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
      }),
    );
  };
};
