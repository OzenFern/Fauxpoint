import { AppError } from "@/libs/errors.ts";

export type WorkspaceErrorCode =
  "workspace_not_found" | "workspace_slug_conflict";

export class WorkspaceError extends AppError {
  constructor(status: number, code: WorkspaceErrorCode, message: string) {
    super(status, code, message);
  }
}

export const workspaceNotFound = () =>
  new WorkspaceError(404, "workspace_not_found", "Workspace not found");

export const workspaceSlugConflict = () =>
  new WorkspaceError(
    409,
    "workspace_slug_conflict",
    "A workspace with this slug already exists",
  );
