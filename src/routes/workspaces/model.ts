import { t, type UnwrapSchema } from "elysia";

const Slug = t.String({
  minLength: 3,
  maxLength: 48,
  pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
});

const WorkspaceName = t.String({ minLength: 1, maxLength: 80 });

const AccessMode = t.Union([t.Literal("private"), t.Literal("public")]);

export const WorkspaceParams = t.Object({
  workspaceId: t.String({ format: "uuid" }),
});

export type WorkspaceParams = UnwrapSchema<typeof WorkspaceParams>;

export const WorkspaceResponse = t.Object({
  id: t.String({ format: "uuid" }),
  name: t.String(),
  slug: Slug,
  accessMode: AccessMode,
  hasRuntimeCredential: t.Boolean(),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export type WorkspaceResponse = UnwrapSchema<typeof WorkspaceResponse>;

export const WorkspaceListResponse = t.Array(WorkspaceResponse);

export const RuntimeCredentialResponse = t.Object({
  credential: t.String(),
});

export type RuntimeCredentialResponse = UnwrapSchema<
  typeof RuntimeCredentialResponse
>;

export const ErrorResponse = t.Object({
  error: t.Object({
    code: t.String(),
    message: t.String(),
  }),
});

export const CreateWorkspaceBody = t.Object({
  name: WorkspaceName,
  slug: Slug,
  accessMode: t.Optional(AccessMode),
});

export type CreateWorkspaceBody = UnwrapSchema<typeof CreateWorkspaceBody>;

export const UpdateWorkspace = t.Object(
  {
    name: t.Optional(WorkspaceName),
    slug: t.Optional(Slug),
    accessMode: t.Optional(AccessMode),
  },
  { minProperties: 1 },
);

export type UpdateWorkspace = UnwrapSchema<typeof UpdateWorkspace>;
