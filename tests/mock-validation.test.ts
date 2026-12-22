import { describe, expect, it } from "bun:test";
import {
  isSafeMockPath,
  isSafeResponseHeaders,
  normalizeResponseHeaders,
} from "@/routes/mocks/validation.ts";

describe("isSafeMockPath", () => {
  it.each([
    "/",
    "/users",
    "/users/123",
    "/users/:userId",
    "/users/:userId/posts/:postId",
    "/files/report%20final.pdf",
  ])("accepts %s", (path) => {
    expect(isSafeMockPath(path)).toBe(true);
  });

  it.each([
    "",
    "users",
    "/users/",
    "//users",
    "/users//settings",
    "/users/.",
    "/users/..",
    "/users/:userId/:userId",
    "/users/:user-id",
    "/users/bad path",
    "/users?debug=true",
    "/users#section",
    "/users/100%",
    "/users/%zz",
    `/users/${"a".repeat(600)}`,
  ])("rejects %s", (path) => {
    expect(isSafeMockPath(path)).toBe(false);
  });
});

describe("isSafeResponseHeaders", () => {
  it("accepts ordinary response headers", () => {
    expect(
      isSafeResponseHeaders({
        "Content-Type": "application/json",
        "X-Request-Id": "abc-123",
        "X-Empty": "",
      }),
    ).toBe(true);
  });

  it.each([
    "connection",
    "content-encoding",
    "content-length",
    "date",
    "host",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "server",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
  ])("rejects forbidden header %s", (name) => {
    expect(isSafeResponseHeaders({ [name]: "value" })).toBe(false);
  });

  it("rejects invalid names, values, and duplicate normalized names", () => {
    expect(isSafeResponseHeaders({ "Bad Name": "value" })).toBe(false);
    expect(isSafeResponseHeaders({ "X-Test": "bad\nvalue" })).toBe(false);
    expect(isSafeResponseHeaders({ "X-Test": " padded " })).toBe(false);
    expect(
      isSafeResponseHeaders({ "Content-Type": "a", "content-type": "b" }),
    ).toBe(false);
  });
});

describe("normalizeResponseHeaders", () => {
  it("lowercases header names", () => {
    expect(
      normalizeResponseHeaders({ "Content-Type": "application/json" }),
    ).toEqual({ "content-type": "application/json" });
  });
});
