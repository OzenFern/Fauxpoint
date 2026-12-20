import { Elysia } from "elysia";
import { APIError } from "better-auth";
import type { ElysiaOpenAPIConfig } from "@elysia/openapi";
import { auth } from "../libs/auth";

export function createAuthPlugin(authInstance: typeof auth) {
  return new Elysia({
    name: "better-auth",
  })
    .mount(authInstance.handler)
    .macro({
      auth: {
        async derive({ status, request: { headers } }) {
          let session;
          try {
            session = await authInstance.api.getSession({ headers });
          } catch (error) {
            if (error instanceof APIError) {
              return status(error.statusCode, error.body);
            }
            throw error;
          }

          if (!session) {
            return status(401, "Unauthorized");
          }

          return {
            user: session.user,
            session: session.session,
          };
        },
      },
    })
    .as("plugin");
}

const allowedPaths = new Set([
  // Authentication
  "/sign-in/email",
  "/sign-up/email",

  // API key management
  "/api-key/create",
  "/api-key/list",
  "/api-key/get",
  "/api-key/update",
  "/api-key/delete",
]);

type OpenAPIDocumentation = NonNullable<ElysiaOpenAPIConfig["documentation"]>;
type DocumentationPaths = NonNullable<OpenAPIDocumentation["paths"]>;
type DocumentationComponents = NonNullable<OpenAPIDocumentation["components"]>;

type GeneratedSchema = Awaited<
  ReturnType<typeof auth.api.generateOpenAPISchema>
>;
type GeneratedPaths = GeneratedSchema["paths"];

let _schema: ReturnType<typeof auth.api.generateOpenAPISchema>;

const getSchema = () => (_schema ??= auth.api.generateOpenAPISchema());

export const OpenAPI = {
  getPaths: async (prefix = "/api/auth") => {
    const { paths } = await getSchema();
    const reference: GeneratedPaths = {};

    for (const path of Object.keys(paths)) {
      const item = paths[path];
      if (!item || !allowedPaths.has(path)) continue;

      const key = prefix + path;
      reference[key] = item;

      for (const method of ["get", "post", "put", "patch", "delete"] as const) {
        const operation = item[method];
        if (operation) operation.tags = ["Better Auth"];
      }
    }

    return reference as unknown as DocumentationPaths;
  },

  components: getSchema().then(
    ({ components }) => components as unknown as DocumentationComponents,
  ),
} as const;

export const authPlugin = createAuthPlugin(auth);
