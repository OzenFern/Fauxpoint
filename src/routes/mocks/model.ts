import { t, type UnwrapSchema } from "elysia";
import {
  isSafeMockPath,
  isSafeResponseHeaders,
  MAX_HEADER_VALUE_LENGTH,
  MAX_MOCK_DELAY_MS,
  MAX_MOCK_PATH_LENGTH,
} from "@/routes/mocks/validation.ts";

const MockMethod = t.Union([
  t.Literal("GET"),
  t.Literal("POST"),
  t.Literal("PUT"),
  t.Literal("PATCH"),
  t.Literal("DELETE"),
  t.Literal("HEAD"),
  t.Literal("OPTIONS"),
]);

const MockPath = t.Refine(
  t.String({ minLength: 1, maxLength: MAX_MOCK_PATH_LENGTH }),
  isSafeMockPath,
  () => "Invalid mock path",
);

const MockStatusCode = t.Integer({ minimum: 100, maximum: 599 });

const MockDelayMs = t.Integer({
  minimum: 0,
  maximum: MAX_MOCK_DELAY_MS,
});

const ResponseHeaders = t.Refine(
  t.Record(t.String(), t.String({ maxLength: MAX_HEADER_VALUE_LENGTH })),
  isSafeResponseHeaders,
  () => "Invalid response headers",
);

const MockBody = t.Any();

export const MockWorkspaceParams = t.Object({
  workspaceId: t.String({ format: "uuid" }),
});

export type MockWorkspaceParams = UnwrapSchema<typeof MockWorkspaceParams>;

export const MockParams = t.Object({
  workspaceId: t.String({ format: "uuid" }),
  mockId: t.String({ format: "uuid" }),
});

export type MockParams = UnwrapSchema<typeof MockParams>;

export const MockResponse = t.Object({
  id: t.String({ format: "uuid" }),
  method: MockMethod,
  path: MockPath,
  statusCode: MockStatusCode,
  headers: ResponseHeaders,
  body: MockBody,
  delayMs: MockDelayMs,
  enabled: t.Boolean(),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export type MockResponse = UnwrapSchema<typeof MockResponse>;

export const MockListResponse = t.Array(MockResponse);

export const ErrorResponse = t.Object({
  error: t.Object({
    code: t.String(),
    message: t.String(),
  }),
});

export const CreateMockBody = t.Object({
  method: MockMethod,
  path: MockPath,
  statusCode: MockStatusCode,
  headers: t.Optional(ResponseHeaders),
  body: MockBody,
  delayMs: t.Optional(MockDelayMs),
  enabled: t.Optional(t.Boolean()),
});

export type CreateMockBody = UnwrapSchema<typeof CreateMockBody>;

export const UpdateMockBody = t.Object(
  {
    method: t.Optional(MockMethod),
    path: t.Optional(MockPath),
    statusCode: t.Optional(MockStatusCode),
    headers: t.Optional(ResponseHeaders),
    body: t.Optional(MockBody),
    delayMs: t.Optional(MockDelayMs),
    enabled: t.Optional(t.Boolean()),
  },
  { minProperties: 1 },
);

export type UpdateMockBody = UnwrapSchema<typeof UpdateMockBody>;
