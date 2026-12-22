import { Elysia, t } from "elysia";
import { authGuard } from "@/plugins/auth.ts";
import {
  CreateMockBody,
  ErrorResponse,
  MockListResponse,
  MockParams,
  MockResponse,
  MockWorkspaceParams,
  UpdateMockBody,
} from "@/routes/mocks/model.ts";
import {
  createMock,
  deleteMock,
  getMock,
  listMocks,
  updateMock,
} from "@/routes/mocks/service.ts";

const apiKeySecurity = [{ "x-api-key": [] }];

// Every /api/v1 route can fail auth (401) or request validation (422).
const commonErrors = { 401: ErrorResponse, 422: ErrorResponse } as const;

const mocks = new Elysia({
  name: "mocks",
  prefix: "/workspaces/:workspaceId/mocks",
})
  .use(authGuard)
  .guard({
    schema: "merge",
    auth: true,
    response: { 404: ErrorResponse, ...commonErrors },
    detail: { tags: ["Mocks"], security: apiKeySecurity },
    params: MockWorkspaceParams,
  })
  .get(
    "/",
    {
      detail: {
        summary: "List mocks",
        description: "List all mocks configured in a workspace.",
      },
      response: {
        200: MockListResponse,
      },
    },
    ({ user, params }) => listMocks(user.id, params.workspaceId),
  )
  .post(
    "/",
    {
      detail: {
        summary: "Create mock",
        description:
          "Create a static mock response for a workspace. Method and path pairs are unique within the workspace.",
      },
      body: CreateMockBody,
      response: {
        201: MockResponse,
        409: ErrorResponse,
      },
    },
    ({ user, params, body, set }) => {
      set.status = 201;
      return createMock(user.id, params.workspaceId, body);
    },
  )
  .group(
    "/:mockId",
    {
      schema: "merge",
      params: MockParams,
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
              summary: "Get mock",
              description: "Get a mock by ID within a workspace.",
            },
            response: {
              200: MockResponse,
            },
          },
          ({ user, params }) =>
            getMock(user.id, params.workspaceId, params.mockId),
        )
        .patch(
          "/",
          {
            detail: {
              summary: "Update mock",
              description:
                "Partially update a mock's route, response, delay, or enabled state.",
            },
            body: UpdateMockBody,
            response: {
              200: MockResponse,
              409: ErrorResponse,
            },
          },
          ({ user, params, body }) =>
            updateMock(user.id, params.workspaceId, params.mockId, body),
        )
        .delete(
          "/",
          {
            detail: {
              summary: "Delete mock",
              description: "Delete a mock from a workspace.",
            },
            response: {
              204: t.Void(),
            },
          },
          ({ user, params, set }) => {
            set.status = 204;
            return deleteMock(user.id, params.workspaceId, params.mockId);
          },
        ),
  );

export default mocks;
