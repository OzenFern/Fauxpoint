import { Elysia } from "elysia";
import { authGuard } from "@/plugins/auth.ts";
import {
  ErrorResponse,
  LogEntryResponse,
  LogListQuery,
  LogListResponse,
  LogParams,
  LogWorkspaceParams,
} from "@/routes/logs/model.ts";
import { getLog, listLogs } from "@/routes/logs/service.ts";

const apiKeySecurity = [{ "x-api-key": [] }];

// Every /api/v1 route can fail auth (401) or request validation (422).
const commonErrors = { 401: ErrorResponse, 422: ErrorResponse } as const;

const logs = new Elysia({
  name: "logs",
  prefix: "/workspaces/:workspaceId/logs",
})
  .use(authGuard)
  .guard({
    schema: "merge",
    auth: true,
    response: { 404: ErrorResponse, ...commonErrors },
    detail: { tags: ["Logs"], security: apiKeySecurity },
    params: LogWorkspaceParams,
  })
  .get(
    "/",
    {
      detail: {
        summary: "List request logs",
        description:
          "List runtime request log entries for a workspace, newest first. Supports cursor pagination and filters.",
      },
      query: LogListQuery,
      response: {
        200: LogListResponse,
      },
    },
    ({ user, params, query }) => listLogs(user.id, params.workspaceId, query),
  )
  .group(
    "/:logId",
    {
      schema: "merge",
      params: LogParams,
    },
    (app) =>
      app.get(
        "/",
        {
          detail: {
            summary: "Get request log",
            description: "Get a single runtime request log entry by ID.",
          },
          response: {
            200: LogEntryResponse,
          },
        },
        ({ user, params }) => getLog(user.id, params.workspaceId, params.logId),
      ),
  );

export default logs;
