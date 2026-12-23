import { describe, expect, it } from "bun:test";
import { matchMock, normalizeRequestPath } from "@/routes/runtime/matcher.ts";

type Candidate = { method: string; path: string; id: string };

const candidate = (method: string, path: string, id = path): Candidate => ({
  method,
  path,
  id,
});

describe("normalizeRequestPath", () => {
  it("keeps the root path", () => {
    expect(normalizeRequestPath("/")).toBe("/");
  });

  it("strips trailing slashes", () => {
    expect(normalizeRequestPath("/users/")).toBe("/users");
    expect(normalizeRequestPath("/users///")).toBe("/users");
  });

  it("collapses repeated slashes", () => {
    expect(normalizeRequestPath("/users//x")).toBe("/users/x");
    expect(normalizeRequestPath("//users///x//")).toBe("/users/x");
  });
});

describe("matchMock", () => {
  it("matches an exact static path", () => {
    const mocks = [candidate("GET", "/users")];
    const match = matchMock(mocks, "GET", "/users");
    expect(match?.route.path).toBe("/users");
    expect(match?.params).toEqual({});
  });

  it("matches the root path", () => {
    const mocks = [candidate("GET", "/")];
    expect(matchMock(mocks, "GET", "/")?.route.path).toBe("/");
    expect(matchMock(mocks, "GET", "")?.route.path).toBe("/");
  });

  it("captures dynamic parameters", () => {
    const mocks = [candidate("GET", "/users/:userId/orders/:orderId")];
    const match = matchMock(mocks, "GET", "/users/42/orders/7");
    expect(match?.params).toEqual({ userId: "42", orderId: "7" });
  });

  it("prefers static routes over dynamic routes", () => {
    const mocks = [
      candidate("GET", "/users/:userId", "dynamic"),
      candidate("GET", "/users/new", "static"),
    ];
    expect(matchMock(mocks, "GET", "/users/new")?.route.id).toBe("static");
    expect(matchMock(mocks, "GET", "/users/123")?.route.id).toBe("dynamic");
  });

  it("prefers routes with more static segments", () => {
    const mocks = [
      candidate("GET", "/:resource/:id"),
      candidate("GET", "/users/:id"),
    ];
    expect(matchMock(mocks, "GET", "/users/1")?.route.path).toBe("/users/:id");
  });

  it("is deterministic for equally specific dynamic routes", () => {
    const mocks = [
      candidate("GET", "/users/:name"),
      candidate("GET", "/users/:id"),
    ];
    const first = matchMock(mocks, "GET", "/users/x");
    const second = matchMock([...mocks].reverse(), "GET", "/users/x");
    expect(first?.route.path).toBe(second?.route.path);
    expect(first?.route.path).toBe("/users/:id");
  });

  it("matches the HTTP method", () => {
    const mocks = [candidate("POST", "/users")];
    expect(matchMock(mocks, "GET", "/users")).toBeUndefined();
    expect(matchMock(mocks, "POST", "/users")?.route.path).toBe("/users");
  });

  it("does not match different segment counts", () => {
    const mocks = [candidate("GET", "/users/:id")];
    expect(matchMock(mocks, "GET", "/users")).toBeUndefined();
    expect(matchMock(mocks, "GET", "/users/1/extra")).toBeUndefined();
  });

  it("does not match when a segment is missing", () => {
    const mocks = [candidate("GET", "/users/:id")];
    expect(matchMock(mocks, "GET", "/users//")).toBeUndefined();
    expect(matchMock(mocks, "GET", "/users")).toBeUndefined();
  });

  it("matches paths with repeated slashes after normalization", () => {
    const mocks = [candidate("GET", "/users/:id")];
    expect(matchMock(mocks, "GET", "/users//42")?.params).toEqual({
      id: "42",
    });
  });

  it("does not match query strings; the route strips them before matching", () => {
    const mocks = [candidate("GET", "/users")];
    expect(matchMock(mocks, "GET", "/users?debug=true")).toBeUndefined();
  });
});
