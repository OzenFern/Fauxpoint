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
import { Elysia } from "elysia";
import { rateLimitPlugin } from "@/plugins/rate-limit.ts";

const LIMIT = 120;
const WINDOW_MS = 60_000;

let currentTime = Date.now();

const app = new Elysia()
  .use(rateLimitPlugin)
  .get("/ping", () => "pong")
  .get("/other", () => "pong")
  .get("/health/live", () => "ok");

function request(
  path: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  return app.handle(new Request(`http://localhost${path}`, { headers }));
}

async function sendRequests(path: string, count: number) {
  const responses: Response[] = [];

  // Keep requests sequential so the test does not depend on request ordering.
  for (let i = 0; i < count; i++) {
    responses.push(await request(path));
  }

  return responses;
}

beforeAll(() => {
  // Control the rate limiter's clock without waiting for real time to pass.
  spyOn(Date, "now").mockImplementation(() => currentTime);
  // Silence console.warn()
  spyOn(console, "warn").mockImplementation(() => {});
});

beforeEach(() => {
  // Give each test a fresh rate-limit window.
  currentTime += WINDOW_MS + 1;
});

afterAll(() => {
  mock.restore();
});

describe("rateLimitPlugin", () => {
  it("allows the configured number of requests and then returns 429", async () => {
    const allowedResponses = await sendRequests("/ping", LIMIT);

    expect(allowedResponses.every((response) => response.status === 200)).toBe(
      true,
    );

    const limitedResponse = await request("/ping");

    expect(limitedResponse.status).toBe(429);
    expect(limitedResponse.headers.get("ratelimit-limit")).toBe(String(LIMIT));
    expect(limitedResponse.headers.get("ratelimit-remaining")).toBe("0");
    expect(limitedResponse.headers.get("retry-after")).toBe("60");
  });

  it("shares the request limit across routes", async () => {
    await sendRequests("/ping", LIMIT);

    const response = await request("/other");

    expect(response.status).toBe(429);
  });

  it("does not count health-check requests towards the limit", async () => {
    const healthResponses = await sendRequests("/health/live", 5);

    expect(healthResponses.every((response) => response.status === 200)).toBe(
      true,
    );

    const firstApiResponse = await request("/ping");

    expect(firstApiResponse.status).toBe(200);
    expect(firstApiResponse.headers.get("ratelimit-remaining")).toBe(
      String(LIMIT - 1),
    );

    await sendRequests("/ping", LIMIT - 1);

    const limitedApiResponse = await request("/ping");
    expect(limitedApiResponse.status).toBe(429);

    // Health checks remain available after the API limit is reached.
    const healthResponse = await request("/health/live");
    expect(healthResponse.status).toBe(200);
  });

  it("resets the request limit when the window expires", async () => {
    await sendRequests("/ping", LIMIT);

    expect((await request("/ping")).status).toBe(429);

    currentTime += WINDOW_MS + 1;

    const response = await request("/ping");

    expect(response.status).toBe(200);
    expect(response.headers.get("ratelimit-remaining")).toBe(String(LIMIT - 1));
  });

  it("does not let clients bypass the limit with forwarded-IP headers", async () => {
    await sendRequests("/ping", LIMIT);

    const response = await request("/ping", {
      "cf-connecting-ip": "203.0.113.99",
      "x-forwarded-for": "203.0.113.99",
    });

    expect(response.status).toBe(429);
  });
});
