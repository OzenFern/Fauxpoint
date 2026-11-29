import { Elysia } from "elysia";
import { auth } from "../libs/auth";

export const authPlugin = new Elysia({
  name: "auth",
})
  .mount(auth.handler)
  .macro({
    auth: {
      async derive({ status, request: { headers } }) {
        const session = await auth.api.getSession({
          headers,
        });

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
