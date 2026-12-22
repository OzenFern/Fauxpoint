import { AppError } from "@/libs/errors.ts";

export type RuntimeErrorCode =
  "workspace_not_found" | "unauthorized" | "mock_not_found";

export class RuntimeError extends AppError {
  constructor(status: number, code: RuntimeErrorCode, message: string) {
    super(status, code, message);
  }
}

export const runtimeWorkspaceNotFound = () =>
  new RuntimeError(404, "workspace_not_found", "Workspace not found");

export const runtimeUnauthorized = () =>
  new RuntimeError(401, "unauthorized", "Unauthorized");

export const runtimeMockNotFound = () =>
  new RuntimeError(404, "mock_not_found", "No mock matches this request");
