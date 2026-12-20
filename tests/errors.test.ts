import { describe, expect, it } from "bun:test";
import { Elysia, t } from "elysia";
import { AppError } from "@/libs/errors.ts";
import { errorHandler } from "@/plugins/error-handler.ts";

const app = new Elysia()
  .onError(errorHandler)
  .post("/echo", { body: t.Object({ name: t.String() }) }, ({ body }) => body)
  .get("/app-error", () => {
    throw new AppError(418, "teapot", "Short and stout");
  })
  .get("/app-error-body", () => {
    throw new AppError(503, "custom", "Custom body", { detail: "overridden" });
  })
  .get("/boom", () => {
    throw new Error("boom");
  });

const get = (path: string) =>
  app.handle(new Request(`http://localhost${path}`));

describe("global error handler", () => {
  it("returns a consistent 404 shape for unknown routes", async () => {
    const res = await get("/does-not-exist");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "not_found", message: "Resource not found" },
    });
  });

  it("returns 422 with a stable code for schema violations", async () => {
    const res = await app.handle(
      new Request("http://localhost/echo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: 42 }),
      }),
    );

    expect(res.status).toBe(422);

    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_error");
  });

  it("returns 400 for malformed JSON bodies", async () => {
    const res = await app.handle(
      new Request("http://localhost/echo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not json",
      }),
    );

    expect(res.status).toBe(400);

    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("invalid_request");
  });

  it("maps AppError to its status, code, and message", async () => {
    const res = await get("/app-error");

    expect(res.status).toBe(418);
    expect(await res.json()).toEqual({
      error: { code: "teapot", message: "Short and stout" },
    });
  });

  it("prefers a custom response body when the error provides one", async () => {
    const res = await get("/app-error-body");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ detail: "overridden" });
  });

  it("returns 500 without leaking internals for unexpected errors", async () => {
    const res = await get("/boom");

    expect(res.status).toBe(500);

    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe("internal_server_error");
    expect(JSON.stringify(body)).not.toContain("boom");
  });
});
