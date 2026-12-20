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
import { authPlugin } from "@/plugins/auth.ts";

const workspaces = new Elysia({ prefix: "/workspaces" })
  .use(authPlugin)
  .guard({ auth: true })
  .get(
    "/",
    {
      response: {
        200: WorkspaceListResponse,
      },
    },
    ({ user }) => listWorkspaces(user.id),
  )
  .post(
    "/",
    {
      body: CreateWorkspaceBody,
      response: {
        201: WorkspaceResponse,
        409: ErrorResponse,
      },
    },
    ({ user, body, set }) => {
      set.status = 201;
      return createWorkspace(user.id, body);
    },
  )
  .group("/:workspaceId", { params: WorkspaceParams }, (app) =>
    app
      .get(
        "/",
        {
          response: {
            200: WorkspaceResponse,
            404: ErrorResponse,
          },
        },
        ({ user, params }) => getWorkspace(user.id, params.workspaceId),
      )
      .patch(
        "/",
        {
          body: UpdateWorkspace,
          response: {
            200: WorkspaceResponse,
            404: ErrorResponse,
            409: ErrorResponse,
          },
        },
        ({ user, params, body }) =>
          updateWorkspace(user.id, params.workspaceId, body),
      )
      .delete(
        "/",
        {
          response: {
            204: t.Void(),
            404: ErrorResponse,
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
          response: {
            201: RuntimeCredentialResponse,
            404: ErrorResponse,
          },
        },
        ({ user, params, set }) => {
          set.status = 201;
          return rotateRuntimeCredential(user.id, params.workspaceId);
        },
      ),
  );

export default workspaces;
