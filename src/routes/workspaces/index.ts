import { Elysia, t } from "elysia";
import {
  CreateWorkspaceBody,
  ErrorResponse,
  RuntimeCredentialResponse,
  UpdateWorkspace,
  WorkspaceListResponse,
  WorkspaceParams,
  WorkspaceResponse,
} from "@/routes/workspaces/model.ts";
import {
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  listWorkspaces,
  rotateRuntimeCredential,
  updateWorkspace,
} from "@/routes/workspaces/service.ts";
import { authGuard } from "@/plugins/auth.ts";

const apiKeySecurity = [{ "x-api-key": [] }];

// Every /api/v1 route can fail auth (401) or request validation (422).
const commonErrors = { 401: ErrorResponse, 422: ErrorResponse } as const;

const workspaces = new Elysia({ prefix: "/workspaces", name: "workspaces" })
  .use(authGuard)
  .guard({
    schema: "merge",
    auth: true,
    response: { ...commonErrors },
    detail: { tags: ["Workspaces"], security: apiKeySecurity },
  })
  .get(
    "/",
    {
      detail: {
        summary: "List workspaces",
        description: "List all workspaces owned by the authenticated user.",
      },
      response: {
        200: WorkspaceListResponse,
      },
    },
    ({ user }) => listWorkspaces(user.id),
  )
  .post(
    "/",
    {
      detail: {
        summary: "Create workspace",
        description:
          'Create a workspace. Slugs are globally unique; accessMode defaults to "private".',
        security: apiKeySecurity,
      },
      body: CreateWorkspaceBody,
      response: {
        201: WorkspaceResponse,
        409: ErrorResponse,
        ...commonErrors,
      },
    },
    ({ user, body, set }) => {
      set.status = 201;
      return createWorkspace(user.id, body);
    },
  )
  .group(
    "/:workspaceId",
    {
      schema: "merge",
      params: WorkspaceParams,
      response: {
        404: ErrorResponse,
      },
    },
    (app) =>
      app
        .get(
          "/",
          {
            detail: {
              summary: "Get workspace",
              description: "Get a workspace by ID.",
            },
            response: {
              200: WorkspaceResponse,
            },
          },
          ({ user, params }) => getWorkspace(user.id, params.workspaceId),
        )
        .patch(
          "/",
          {
            detail: {
              summary: "Update workspace",
              description:
                "Partially update a workspace's name, slug, or access mode.",
            },
            body: UpdateWorkspace,
            response: {
              200: WorkspaceResponse,
              409: ErrorResponse,
            },
          },
          ({ user, params, body }) =>
            updateWorkspace(user.id, params.workspaceId, body),
        )
        .delete(
          "/",
          {
            detail: {
              summary: "Delete workspace",
              description: "Delete a workspace and its resources.",
            },
            response: {
              204: t.Void(),
            },
          },
          ({ user, params, set }) => {
            set.status = 204;
            return deleteWorkspace(user.id, params.workspaceId);
          },
        )
        .post(
          "/runtime-credentials",
          {
            detail: {
              summary: "Issue runtime credential",
              description:
                "Generate a new runtime credential for the workspace, replacing any existing one. The secret is returned only in this response.",
            },
            response: {
              201: RuntimeCredentialResponse,
            },
          },
          ({ user, params, set }) => {
            set.status = 201;
            return rotateRuntimeCredential(user.id, params.workspaceId);
          },
        ),
  );

export default workspaces;
