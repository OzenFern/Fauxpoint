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
import { like } from "drizzle-orm";
import { Elysia } from "elysia";
import { authPlugin } from "@/plugins/auth.ts";
import { db } from "@db/index.ts";
import { user as userTable } from "@db/schema/auth-schema.ts";

const BASE_URL = "http://localhost";
const AUTH_ORIGIN = new URL(process.env.BETTER_AUTH_URL ?? `${BASE_URL}:3000`)
  .origin;

const RUN_ID = `auth-test-${crypto.randomUUID()}`;
const PASSWORD = "da780626729e9d852a2863e3";

const emailFor = (name: string) => `${RUN_ID}-${name}@example.test`;

let now = Date.now();

const app = new Elysia()
  .use(authPlugin)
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
  } = {},
) {
  const headers = new Headers();

  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }

  if (options.authEndpoint) {
    headers.set("origin", AUTH_ORIGIN);
  }

  if (options.cookie) {
    headers.set("cookie", options.cookie);
  }

  return app.handle(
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

async function signUp(name: string) {
  return authPost("/sign-up/email", {
    name,
    email: emailFor(name),
    password: PASSWORD,
  });
}

beforeAll(() => {
  spyOn(Date, "now").mockImplementation(() => now);
  spyOn(console, "warn").mockImplementation(() => {});
});

beforeEach(() => {
  now += 61_000;
});

afterAll(async () => {
  mock.restore();
  // The Better Auth schema should cascade deletes to related sessions/accounts.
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

      const protectedResponse = await request("/whoami", { cookie });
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
      const response = await request("/whoami", {
        cookie: "better-auth.session_token=invalid-token",
      });

      expect(response.status).toBe(401);
    });

    it("provides the authenticated user to the route handler", async () => {
      const signUpResponse = await signUp("frank");
      const cookie = sessionCookie(signUpResponse);

      const response = await request("/whoami", { cookie });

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
        request("/whoami", { cookie: firstCookie }),
        request("/whoami", { cookie: secondCookie }),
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
