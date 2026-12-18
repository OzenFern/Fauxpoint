import { Elysia } from "elysia";
import { APIError } from "better-auth";
import { auth } from "../libs/auth";

export function createAuthPlugin(authInstance: typeof auth) {
  return new Elysia({
    name: "auth",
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
    });
}

export const authPlugin = createAuthPlugin(auth);
