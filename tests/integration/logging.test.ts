import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { Elysia } from "elysia";
import app from "@/app.ts";
import { requestLogPlugin } from "@/plugins/request-log.ts";
import { errorHandler } from "@/plugins/error-handler.ts";
import { logger } from "@/libs/logger.ts";

type LogLevel = "info" | "warn" | "error";

type LogCall = {
  level: LogLevel;
  arg: unknown;
  msg?: unknown;
};

const originalLevel = logger.level;
let logCalls: LogCall[] = [];
let restoreSpies = () => {};

function captureLogs() {
  logCalls = [];
  logger.level = "debug";

  const spies = (["info", "warn", "error"] as const).map((level) =>
    spyOn(logger, level).mockImplementation((arg: unknown, msg?: unknown) => {
      logCalls.push({
        level,
        arg: typeof arg === "object" && arg !== null ? { ...arg } : arg,
        msg,
      });
    }),
  );

  restoreSpies = () => spies.forEach((spy) => spy.mockRestore());
}

const accessLogs = () =>
  logCalls.filter((call) => call.msg === "Request completed");

const unhandledErrorLogs = () =>
  logCalls.filter((call) => call.msg === "Unhandled request error");

const request = (path: string) =>
  app.handle(new Request(`http://localhost${path}`));

afterEach(() => {
  restoreSpies();
  logger.level = originalLevel;
});

describe("request logging", () => {
  it("logs successful responses at info level", async () => {
    captureLogs();

    const res = await request("/health/live");

    expect(res.status).toBe(200);
    expect(accessLogs()).toHaveLength(1);
    expect(accessLogs()[0]).toMatchObject({
      level: "info",
      arg: {
        method: "GET",
        path: "/health/live",
        status: 200,
      },
    });
    expect(logCalls).toHaveLength(1);
  });

  it("logs 404 responses at warn level", async () => {
    captureLogs();

    const res = await request("/does-not-exist");

    expect(res.status).toBe(404);
    expect(accessLogs()).toHaveLength(1);
    expect(accessLogs()[0]).toMatchObject({
      level: "warn",
      arg: {
        method: "GET",
        path: "/does-not-exist",
        status: 404,
      },
    });
    expect(logCalls).toHaveLength(1);
  });

  it("logs explicit 500 responses at error level", async () => {
    captureLogs();

    const testApp = new Elysia()
      .use(requestLogPlugin)
      .get("/error", ({ set }) => {
        set.status = 500;
        return { error: "Internal server error" };
      });

    const res = await testApp.handle(new Request("http://localhost/error"));

    expect(res.status).toBe(500);
    expect(accessLogs()).toHaveLength(1);
    expect(accessLogs()[0]).toMatchObject({
      level: "error",
      arg: {
        method: "GET",
        path: "/error",
        status: 500,
      },
    });
    expect(logCalls).toHaveLength(1);
  });

  it("logs thrown exceptions via the access log and error handler", async () => {
    captureLogs();

    const testApp = new Elysia()
      .use(requestLogPlugin)
      .onError(errorHandler)
      .get("/boom", () => {
        throw new Error("boom");
      });

    const res = await testApp.handle(new Request("http://localhost/boom"));

    expect(res.status).toBe(500);
    expect(accessLogs()).toHaveLength(1);
    expect(accessLogs()[0]).toMatchObject({
      level: "error",
      arg: {
        method: "GET",
        path: "/boom",
        status: 500,
      },
    });

    expect(unhandledErrorLogs()).toHaveLength(1);
    expect(unhandledErrorLogs()[0]?.level).toBe("error");
    expect(logCalls).toHaveLength(2);
  });
});
