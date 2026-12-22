import { AppError } from "@/libs/errors.ts";

export type RuntimeErrorCode =
  "workspace_not_found" | "unauthorized" | "mock_not_found";

export class RuntimeError extends AppError {
  // Set when the workspace was resolved, so the request can be attributed
  // to a workspace in request logs. Unknown workspaces cannot be logged
  // because request_logs.workspace_id is required.
  constructor(
    status: number,
    code: RuntimeErrorCode,
    message: string,
    readonly workspaceId?: string,
  ) {
    super(status, code, message);
  }
}

export const runtimeWorkspaceNotFound = () =>
  new RuntimeError(404, "workspace_not_found", "Workspace not found");

export const runtimeUnauthorized = (workspaceId: string) =>
  new RuntimeError(401, "unauthorized", "Unauthorized", workspaceId);

export const runtimeMockNotFound = (workspaceId: string) =>
  new RuntimeError(
    404,
    "mock_not_found",
    "No mock matches this request",
    workspaceId,
  );
