import { t } from "elysia";

export const RuntimeErrorResponse = t.Object({
  error: t.Object({
    code: t.String(),
    message: t.String(),
  }),
});

// The runtime serves whatever JSON body a mock configured, so there is no
// fixed success schema; only the error envelope is part of the contract.
export type RuntimeMock = {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
};

// Internal result of serveMock: the served response plus the identifiers
// needed to attribute the request in request_logs.
export type ServedMock = RuntimeMock & {
  id: string;
  workspaceId: string;
};
