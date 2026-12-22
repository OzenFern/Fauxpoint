import type { RuntimeMock } from "@/routes/runtime/model.ts";

// Statuses that forbid a response body; the Fetch spec also rejects bodies
// for 1xx responses, which cannot be produced by `new Response`.
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

export const buildMockResponse = (mock: RuntimeMock): Response => {
  const headers = new Headers();
  let hasContentType = false;

  for (const [name, value] of Object.entries(mock.headers)) {
    headers.set(name, value);
    if (name.toLowerCase() === "content-type") {
      hasContentType = true;
    }
  }

  if (!hasContentType) {
    headers.set("content-type", "application/json");
  }

  const body = NULL_BODY_STATUSES.has(mock.statusCode)
    ? null
    : JSON.stringify(mock.body);

  return new Response(body, { status: mock.statusCode, headers });
};
