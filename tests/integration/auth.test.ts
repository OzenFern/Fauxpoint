import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from "bun:test";
import { eq, inArray, like } from "drizzle-orm";
import { Elysia } from "elysia";
import { testUtils } from "better-auth/plugins";
import type { TestHelpers } from "better-auth/plugins";
import { createAuth } from "@/libs/auth.ts";
import { errorHandler } from "@/plugins/error-handler.ts";
import { createAuthGuard } from "@/plugins/auth.ts";
import { db } from "@db/index.ts";
import {
  apikey as apikeyTable,
  user as userTable,
} from "@db/schema/auth-schema.ts";

const BASE_URL = "http://localhost";
const AUTH_ORIGIN = new URL(process.env.BETTER_AUTH_URL ?? `${BASE_URL}:3000`)
  .origin;

const RUN_ID = `auth-test-${crypto.randomUUID()}`;
const PASSWORD = "da780626729e9d852a2863e3";

const emailFor = (name: string) => `${RUN_ID}-${name}@example.test`;
const usernameFor = (name: string) => `${name}${RUN_ID.slice(-6)}`;

let now = Date.now();

// Test-only auth instance with the test-utils plugin; production auth is untouched.
const testAuth = createAuth([testUtils()]);

const app = new Elysia()
  .onError(errorHandler)
  .use(createAuthGuard(testAuth))
  .mount(testAuth.handler)
  .get("/public", () => ({ message: "public" }))
  .get("/whoami", { auth: true }, ({ user }) => ({
    id: user.id,
    email: user.email,
  }));

// Session-auth variant of the guard, for tests that exercise cookie sessions.
// The default guard is API-key-only, matching the management API.
const sessionApp = new Elysia()
  .onError(errorHandler)
  .use(createAuthGuard(testAuth, { allowSessionAuth: true }))
  .mount(testAuth.handler)
  .get("/public", () => ({ message: "public" }))
  .get("/whoami", { auth: true }, ({ user }) => ({
    id: user.id,
    email: user.email,
  }));

function request(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    cookie?: string;
    authEndpoint?: boolean;
    headers?: Record<string, string>;
  } = {},
  target: typeof app | typeof sessionApp = app,
) {
  const headers = new Headers(options.headers);

  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }

  if (options.authEndpoint) {
    headers.set("origin", AUTH_ORIGIN);
  }

  if (options.cookie) {
    headers.set("cookie", options.cookie);
  }

  return target.handle(
    new Request(
      `${BASE_URL}${options.authEndpoint ? "/api/auth" : ""}${path}`,
      {
        method: options.method ?? "GET",
        headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
      },
    ),
  );
}

function authPost(path: string, body: unknown, cookie?: string) {
  return request(path, {
    method: "POST",
    body,
    cookie,
    authEndpoint: true,
  });
}

/** Convert response cookies into a Cookie request header. */
function sessionCookie(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function signUp(name: string, username?: string) {
  return authPost("/sign-up/email", {
    name,
    username,
    email: emailFor(name),
    password: PASSWORD,
  });
}

function authGet(path: string, cookie?: string) {
  return request(path, { method: "GET", authEndpoint: true, cookie });
}

let test: TestHelpers;

beforeAll(async () => {
  spyOn(Date, "now").mockImplementation(() => now);
  spyOn(console, "warn").mockImplementation(() => {});
  spyOn(console, "error").mockImplementation(() => {});
  const ctx = await testAuth.$context;
  test = (ctx as unknown as { test: TestHelpers }).test;
});

beforeEach(() => {
  now += 61_000;
});

afterAll(async () => {
  mock.restore();
  // The Better Auth schema should cascade deletes to related sessions/accounts.
  const testUsers = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(like(userTable.email, `${RUN_ID}-%`));
  const userIds = testUsers.map((u) => u.id);
  if (userIds.length > 0) {
    // apikey rows have no FK cascade, so remove them before the users.
    await db
      .delete(apikeyTable)
      .where(inArray(apikeyTable.referenceId, userIds));
  }
  await db.delete(userTable).where(like(userTable.email, `${RUN_ID}-%`));
});

describe("Better Auth", () => {
  describe("sign-up", () => {
    it("creates a user and starts a session", async () => {
      const response = await signUp("alice");

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        user: { email: string };
      };

      expect(body.user.email).toBe(emailFor("alice"));
      expect(sessionCookie(response)).not.toBe("");
    });

    it("rejects an email that is already registered", async () => {
      const firstResponse = await signUp("duplicate");
      expect(firstResponse.status).toBe(200);

      const duplicateResponse = await signUp("duplicate");

      expect(duplicateResponse.status).toBeGreaterThanOrEqual(400);
      expect(duplicateResponse.status).toBeLessThan(500);
    });

    it("rejects a password that is too short", async () => {
      const response = await authPost("/sign-up/email", {
        name: "short-password",
        email: emailFor("short-password"),
        password: "short",
      });

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
    });

    it("normalizes email to lowercase and rejects case-variant duplicates", async () => {
      const mixedEmail = `MixedCase${RUN_ID.slice(-6)}@Example.com`;

      const signUpResponse = await authPost("/sign-up/email", {
        name: "mixed-case",
        email: mixedEmail,
        password: PASSWORD,
      });
      expect(signUpResponse.status).toBe(200);

      const stored = await db
        .select({ email: userTable.email })
        .from(userTable)
        .where(eq(userTable.email, mixedEmail.toLowerCase()));
      expect(stored).toHaveLength(1);

      const duplicateResponse = await authPost("/sign-up/email", {
        name: "mixed-case-dup",
        email: mixedEmail.toUpperCase(),
        password: PASSWORD,
      });
      expect(duplicateResponse.status).toBe(422);
    });
  });

  describe("sign-in", () => {
    it("signs in with valid credentials", async () => {
      await signUp("bob");

      const response = await authPost("/sign-in/email", {
        email: emailFor("bob"),
        password: PASSWORD,
      });

      expect(response.status).toBe(200);
      expect(sessionCookie(response)).not.toBe("");
    });

    it("rejects an incorrect password", async () => {
      await signUp("carol");

      const response = await authPost("/sign-in/email", {
        email: emailFor("carol"),
        password: "incorrect-password",
      });

      expect(response.status).toBe(401);
      expect(sessionCookie(response)).toBe("");
    });
  });

  describe("username", () => {
    it("stores the username provided at sign-up", async () => {
      const username = usernameFor("ivan");
      const response = await signUp("ivan", username);

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        user: { username: string | null; displayUsername: string | null };
      };

      expect(body.user.username).toBe(username);
      expect(body.user.displayUsername).toBe(username);
    });

    it("signs in with username and password", async () => {
      const username = usernameFor("judy");
      await signUp("judy", username);

      const response = await authPost("/sign-in/username", {
        username,
        password: PASSWORD,
      });

      expect(response.status).toBe(200);
      expect(sessionCookie(response)).not.toBe("");
    });
  });

  describe("sessions", () => {
    it("returns the session for a valid cookie", async () => {
      const signUpResponse = await signUp("dave");
      const cookie = sessionCookie(signUpResponse);

      const response = await request("/get-session", {
        authEndpoint: true,
        cookie,
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        user: { email: string };
      };

      expect(body.user.email).toBe(emailFor("dave"));
    });

    it("returns null when no session cookie is provided", async () => {
      const response = await request("/get-session", {
        authEndpoint: true,
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toBeNull();
    });

    it("invalidates the session after sign-out", async () => {
      const signUpResponse = await signUp("erin");
      const cookie = sessionCookie(signUpResponse);

      const signOutResponse = await authPost("/sign-out", {}, cookie);
      expect(signOutResponse.status).toBe(200);

      const protectedResponse = await request(
        "/whoami",
        { cookie },
        sessionApp,
      );
      expect(protectedResponse.status).toBe(401);
    });
  });

  describe("auth macro", () => {
    it("allows access to public routes without a session", async () => {
      const response = await request("/public");

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ message: "public" });
    });

    it("rejects access to protected routes without a session", async () => {
      const response = await request("/whoami");

      expect(response.status).toBe(401);
    });

    it("rejects an invalid session cookie", async () => {
      const response = await request(
        "/whoami",
        {
          cookie: "better-auth.session_token=invalid-token",
        },
        sessionApp,
      );

      expect(response.status).toBe(401);
    });

    it("rejects a valid session cookie on the API-key-only guard", async () => {
      const signUpResponse = await signUp("cookieless");
      const cookie = sessionCookie(signUpResponse);

      const response = await request("/whoami", { cookie });

      expect(response.status).toBe(401);
    });

    it("provides the authenticated user to the route handler", async () => {
      const signUpResponse = await signUp("frank");
      const cookie = sessionCookie(signUpResponse);

      const response = await request("/whoami", { cookie }, sessionApp);

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        id: string;
        email: string;
      };

      expect(body.id).toBeTruthy();
      expect(body.email).toBe(emailFor("frank"));
    });

    it("keeps different users' sessions separate", async () => {
      const firstCookie = sessionCookie(await signUp("gina"));
      const secondCookie = sessionCookie(await signUp("hank"));

      const [firstResponse, secondResponse] = await Promise.all([
        request("/whoami", { cookie: firstCookie }, sessionApp),
        request("/whoami", { cookie: secondCookie }, sessionApp),
      ]);

      expect(firstResponse.status).toBe(200);
      expect(secondResponse.status).toBe(200);

      const firstUser = (await firstResponse.json()) as {
        email: string;
      };
      const secondUser = (await secondResponse.json()) as {
        email: string;
      };

      expect(firstUser.email).toBe(emailFor("gina"));
      expect(secondUser.email).toBe(emailFor("hank"));
    });
  });

  describe("API keys", () => {
    async function signUpWithKey(name: string) {
      const user = test.createUser({ email: emailFor(name), name });
      await test.saveUser(user);
      const { headers } = await test.login({ userId: user.id });
      return { cookie: headers.get("cookie") ?? "" };
    }

    it("creates a key with the configured prefix and expiry", async () => {
      const { cookie } = await signUpWithKey("keyowner");

      const response = await authPost(
        "/api-key/create",
        { name: "ci-key" },
        cookie,
      );

      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        id: string;
        name: string;
        key: string;
        prefix: string;
        expiresAt: string;
      };

      expect(body.name).toBe("ci-key");
      expect(body.key).toStartWith("fp_live_");
      expect(body.expiresAt).toBeTruthy();
    });

    it("creates a key without a name when none is provided", async () => {
      const { cookie } = await signUpWithKey("noname");

      const response = await authPost("/api-key/create", {}, cookie);

      expect(response.status).toBe(200);

      const body = (await response.json()) as { key: string };
      expect(body.key).toStartWith("fp_live_");
    });

    it("rejects key management without a session", async () => {
      const response = await authPost("/api-key/create", { name: "noauth" });

      expect(response.status).toBe(401);
    });

    it("lists keys without exposing the secret", async () => {
      const { cookie } = await signUpWithKey("keylister");
      const createResponse = await authPost(
        "/api-key/create",
        { name: "listed-key" },
        cookie,
      );
      expect(createResponse.status).toBe(200);

      const listResponse = await authGet("/api-key/list", cookie);

      expect(listResponse.status).toBe(200);

      const body = (await listResponse.json()) as {
        apiKeys: { name: string; key?: string }[];
      };

      expect(body.apiKeys).toHaveLength(1);
      expect(body.apiKeys[0]?.name).toBe("listed-key");
      expect(body.apiKeys[0]).not.toHaveProperty("key");
    });

    it("gets key metadata by id", async () => {
      const { cookie } = await signUpWithKey("keygetter");
      const createResponse = await authPost(
        "/api-key/create",
        { name: "meta-key" },
        cookie,
      );
      const created = (await createResponse.json()) as { id: string };

      const getResponse = await authGet(
        `/api-key/get?id=${created.id}`,
        cookie,
      );

      expect(getResponse.status).toBe(200);

      const body = (await getResponse.json()) as { name: string };
      expect(body.name).toBe("meta-key");
    });

    it("renames a key via update", async () => {
      const { cookie } = await signUpWithKey("keyrenamer");
      const createResponse = await authPost(
        "/api-key/create",
        { name: "old-name" },
        cookie,
      );
      const created = (await createResponse.json()) as { id: string };

      const updateResponse = await authPost(
        "/api-key/update",
        { keyId: created.id, name: "new-name" },
        cookie,
      );

      expect(updateResponse.status).toBe(200);

      const body = (await updateResponse.json()) as { name: string };
      expect(body.name).toBe("new-name");
    });

    it("deletes a key", async () => {
      const { cookie } = await signUpWithKey("keydeleter");
      const createResponse = await authPost(
        "/api-key/create",
        { name: "doomed-key" },
        cookie,
      );
      const created = (await createResponse.json()) as { id: string };

      const deleteResponse = await authPost(
        "/api-key/delete",
        { keyId: created.id },
        cookie,
      );

      expect(deleteResponse.status).toBe(200);

      const getResponse = await authGet(
        `/api-key/get?id=${created.id}`,
        cookie,
      );
      expect(getResponse.status).toBe(404);
    });

    it("authenticates protected routes via the x-api-key header", async () => {
      const { cookie } = await signUpWithKey("keyuser");
      const createResponse = await authPost(
        "/api-key/create",
        { name: "access-key" },
        cookie,
      );
      const created = (await createResponse.json()) as {
        key: string;
      };

      const response = await request("/whoami", {
        headers: { "x-api-key": created.key },
      });

      expect(response.status).toBe(200);

      const body = (await response.json()) as { email: string };
      expect(body.email).toBe(emailFor("keyuser"));
    });

    it("rejects requests after the per-key rate limit", async () => {
      const { cookie } = await signUpWithKey("keyratelimit");
      const createResponse = await authPost(
        "/api-key/create",
        { name: "limited-key" },
        cookie,
      );
      const created = (await createResponse.json()) as { key: string };

      let limited: Response | undefined;
      for (let i = 0; i < 31; i++) {
        const response = await request("/whoami", {
          headers: { "x-api-key": created.key },
        });
        if (response.status !== 200) {
          limited = response;
          break;
        }
      }

      expect(limited?.status).toBe(429);
      expect(await limited?.text()).toContain("Rate limit exceeded");
    });
  });

  describe("rate limiting", () => {
    it("limits sign-up requests per window", async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        statuses.push((await signUp(`limited-${i}`)).status);
      }

      expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
      expect(statuses[3]).toBe(429);
    });

    it("limits sign-in requests per window, including failed attempts", async () => {
      await signUp("rate-limited");

      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        const response = await authPost("/sign-in/email", {
          email: emailFor("rate-limited"),
          password: "incorrect-password",
        });
        statuses.push(response.status);
      }

      expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
      expect(statuses[3]).toBe(429);
    });

    it("restores the limit after the window elapses", async () => {
      for (let i = 0; i < 4; i++) {
        await signUp(`reset-${i}`);
      }

      now += 61_000;

      expect((await signUp("reset-after")).status).toBe(200);
    });

    it("applies limits per endpoint", async () => {
      for (let i = 0; i < 4; i++) {
        await signUp(`scoped-${i}`);
      }

      const response = await request("/get-session", { authEndpoint: true });
      expect(response.status).toBe(200);
    });
  });
});
