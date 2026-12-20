import { Elysia } from "elysia";
import health from "@/routes/health";
import workspaces from "@/routes/workspaces";
import { OpenAPI } from "@/plugins/auth.ts";
import { auth } from "@/libs/auth.ts";
import { errorHandler } from "@/plugins/error-handler.ts";
import { requestLogPlugin } from "@/plugins/request-log.ts";
import openapi, { fromTypes } from "@elysia/openapi";

const app = new Elysia()
  .use(requestLogPlugin)
  .onError(errorHandler)
  .use(
    openapi({
      references: fromTypes(),
      documentation: {
        components: await OpenAPI.components,
        paths: await OpenAPI.getPaths(),
      },
    }),
  )
  .use(health)
  .mount(auth.handler)
  .group("/api/v1", (api) => api.use(workspaces));

export default app;
export type App = typeof app;
