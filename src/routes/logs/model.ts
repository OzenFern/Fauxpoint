import { t, type UnwrapSchema } from "elysia";

// request_logs.id is a BIGINT; it is exposed as a decimal string so clients
// never lose precision on large values.
const LogId = t.String({ pattern: "^\\d+$" });

export const LogWorkspaceParams = t.Object({
  workspaceId: t.String({ format: "uuid" }),
});

export type LogWorkspaceParams = UnwrapSchema<typeof LogWorkspaceParams>;

export const LogParams = t.Object({
  workspaceId: t.String({ format: "uuid" }),
  logId: LogId,
});

export type LogParams = UnwrapSchema<typeof LogParams>;

export const LogEntryResponse = t.Object({
  id: t.String(),
  mockId: t.Union([t.String({ format: "uuid" }), t.Null()]),
  method: t.String(),
  path: t.String(),
  statusCode: t.Integer({ minimum: 100, maximum: 599 }),
  responseTimeMs: t.Integer({ minimum: 0 }),
  createdAt: t.String(),
});

export type LogEntryResponse = UnwrapSchema<typeof LogEntryResponse>;

export const LogListQuery = t.Object({
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 200, default: 50 })),
  cursor: t.Optional(LogId),
  method: t.Optional(t.String({ minLength: 1, maxLength: 16 })),
  status: t.Optional(t.Integer({ minimum: 100, maximum: 599 })),
  from: t.Optional(t.String({ format: "date-time" })),
  to: t.Optional(t.String({ format: "date-time" })),
});

export type LogListQuery = UnwrapSchema<typeof LogListQuery>;

export const LogListResponse = t.Object({
  logs: t.Array(LogEntryResponse),
  nextCursor: t.Union([t.String(), t.Null()]),
});

export type LogListResponse = UnwrapSchema<typeof LogListResponse>;

export const ErrorResponse = t.Object({
  error: t.Object({
    code: t.String(),
    message: t.String(),
  }),
});
