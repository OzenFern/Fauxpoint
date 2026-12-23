import { sleep } from "k6";
import { apiRequest, checkStatus, runtimeRequest } from "../helpers/checks.ts";
import type { MockFixture } from "./mocks.ts";

const INVALID_API_KEY = "fp_live_invalid";
const INVALID_RUNTIME_KEY = "fp_rt_invalid";

export function authIteration(data: MockFixture, paceSeconds = 2): void {
  const missingKey = apiRequest("GET", "/workspaces", undefined, {
    apiKey: null,
    tags: { name: "AuthBoundary" },
  });
  checkStatus(missingKey, 401, "GET /api/v1/workspaces without API key");

  const invalidKey = apiRequest("GET", "/workspaces", undefined, {
    apiKey: INVALID_API_KEY,
    tags: { name: "AuthBoundary" },
  });
  checkStatus(invalidKey, 401, "GET /api/v1/workspaces with invalid API key");

  const sessionCookie = apiRequest("GET", "/workspaces", undefined, {
    apiKey: null,
    headers: { cookie: "better-auth.session_token=invalid-token" },
    tags: { name: "AuthBoundary" },
  });
  checkStatus(
    sessionCookie,
    401,
    "GET /api/v1/workspaces rejects session cookies",
  );

  const missingRuntimeKey = runtimeRequest(data.slug, "/k6/ping", {
    tags: { name: "AuthBoundary" },
  });
  checkStatus(
    missingRuntimeKey,
    401,
    "runtime rejects a missing workspace credential",
  );

  const invalidRuntimeKey = runtimeRequest(data.slug, "/k6/ping", {
    runtimeKey: INVALID_RUNTIME_KEY,
    tags: { name: "AuthBoundary" },
  });
  checkStatus(
    invalidRuntimeKey,
    401,
    "runtime rejects an invalid workspace credential",
  );

  if (paceSeconds > 0) {
    sleep(paceSeconds);
  }
}
