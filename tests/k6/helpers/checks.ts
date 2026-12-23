import { check, fail } from "k6";
import http from "k6/http";
import type { Params, Response as K6Response } from "k6/http";
import { API_KEY, BASE_URL } from "../config/options.ts";

export type ApiRequestOptions = {
  apiKey?: string | null;
  headers?: Record<string, string>;
  tags?: Record<string, string>;
};

export type RuntimeRequestOptions = {
  method?: string;
  runtimeKey?: string | null;
  headers?: Record<string, string>;
  tags?: Record<string, string>;
};

// Statuses that count as success for http_req_failed in a given test.
// Intentional 4xx responses (auth failures, not-found probes) must be listed
// here or they will inflate the failure-rate threshold.
export function expectStatuses(...statuses: number[]): void {
  http.setResponseCallback(http.expectedStatuses(...statuses));
}

export function requireApiKey(): void {
  if (!API_KEY) {
    fail("API_KEY env var is required (fp_live_... management API key)");
  }
}

export function uniqueSlug(prefix = "k6"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function apiRequest(
  method: string,
  path: string,
  body?: unknown,
  options: ApiRequestOptions = {},
): K6Response {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...options.headers,
  };

  if (options.apiKey !== null) {
    headers["x-api-key"] = options.apiKey ?? API_KEY;
  }

  const params: Params = { headers };
  if (options.tags) params.tags = options.tags;

  return http.request(
    method,
    `${BASE_URL}/api/v1${path}`,
    body === undefined || body === null ? null : JSON.stringify(body),
    params,
  );
}

export function runtimeRequest(
  slug: string,
  path: string,
  options: RuntimeRequestOptions = {},
): K6Response {
  const headers = { ...options.headers };
  if (options.runtimeKey) {
    headers["x-runtime-key"] = options.runtimeKey;
  }

  const params: Params = { headers };
  if (options.tags) params.tags = options.tags;

  return http.request(
    options.method ?? "GET",
    `${BASE_URL}/m/${slug}${path}`,
    null,
    params,
  );
}

export function checkStatus(
  res: K6Response,
  expected: number,
  label: string,
): boolean {
  return check(res, {
    [`${label} returns ${expected}`]: (r) => r.status === expected,
  });
}

export function requireStatus(
  res: K6Response,
  expected: number,
  label: string,
): void {
  if (!checkStatus(res, expected, label)) {
    const body =
      res.body === null
        ? "<empty body>"
        : typeof res.body === "string"
          ? res.body
          : "<binary body>";
    fail(`${label} failed: ${res.status} ${body}`);
  }
}

export function parseJson<T>(res: K6Response, label: string): T {
  try {
    const body = res.json();
    if (body === undefined) {
      fail(`${label} returned an empty or invalid JSON body`);
    }
    return body as T;
  } catch {
    fail(`${label} returned an invalid JSON body`);
  }
}
