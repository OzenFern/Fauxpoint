import { Elysia } from "elysia";
import health from "@/routes/health";
import { authPlugin } from "@/plugins/auth.ts";
import { requestLogPlugin } from "@/plugins/request-log.ts";
import openapi, { fromTypes } from "@elysia/openapi";

const app = new Elysia()
  .use(requestLogPlugin)
  .use(
    openapi({
      references: fromTypes(),
    }),
  )
  .use(health)
  .use(authPlugin)
  .guard({ auth: true });

export default app;
export type App = typeof app;
