import { Elysia } from "elysia";
import { APIError } from "better-auth";
import type { Session, User } from "better-auth";
import type { ElysiaOpenAPIConfig } from "@elysia/openapi";
import { AppError } from "@/libs/errors.ts";
import { auth } from "../libs/auth";

type AuthContext = { user: User; session: Session | null };

// Both guard modes must return this exact shape: Elysia merges union return
// types into optional context properties, which breaks route typing.
const authContext = (user: User, session: Session | null): AuthContext => ({
  user,
  session,
});

export function createAuthGuard(
  authInstance: typeof auth,
  options: { allowSessionAuth?: boolean } = {},
) {
  const { allowSessionAuth = false } = options;

  return new Elysia({
    name: "auth-guard",
  }).macro({
    auth: {
      async derive({ status, request: { headers } }) {
        if (!allowSessionAuth) {
          // Management API requires an API key; session cookies are only
          // valid on Better Auth's own /api/auth/* endpoints. The key is
          // verified directly (no session is minted for API keys).
          const key = headers.get("x-api-key");
          if (!key) {
            throw new AppError(401, "unauthorized", "Unauthorized");
          }

          const result = await authInstance.api.verifyApiKey({
            body: { key },
            headers,
          });

          if (!result.valid || !result.key) {
            const code = result.error?.code;
            if (code === "RATE_LIMITED" || code === "USAGE_EXCEEDED") {
              throw new AppError(429, "rate_limited", "Rate limit exceeded");
            }
            throw new AppError(401, "unauthorized", "Unauthorized");
          }

          const context = await authInstance.$context;
          const user = await context.internalAdapter.findUserById(
            result.key.referenceId,
          );
          if (!user) {
            throw new AppError(401, "unauthorized", "Unauthorized");
          }

          return authContext(user, null);
        }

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
          throw new AppError(401, "unauthorized", "Unauthorized");
        }

        return authContext(session.user, session.session);
      },
    },
  });
}

const allowedPaths = new Set([
  // Authentication
  "/sign-in/email",
  "/sign-up/email",
  "/sign-in/username",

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

export const authGuard = createAuthGuard(auth);
