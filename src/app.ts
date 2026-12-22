import { Elysia } from "elysia";
import health from "@/routes/health";
import logs from "@/routes/logs";
import mocks from "@/routes/mocks";
import runtime from "@/routes/runtime";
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
        info: {
          title: "Fauxpoint API",
          version: "0.1.0",
          description:
            "Fauxpoint management API. /api/v1 endpoints authenticate with an API key via the x-api-key header; /api/auth endpoints are provided by Better Auth and use session cookies.",
        },
        components: {
          securitySchemes: {
            "x-api-key": {
              type: "apiKey",
              in: "header",
              name: "x-api-key",
              description:
                "Fauxpoint management API key (fp_live_...). Session cookies are not accepted on /api/v1.",
            },
          },
        },
        paths: await OpenAPI.getPaths(),
      },
    }),
  )
  .use(health)
  .mount(auth.handler)
  .use(runtime)
  .group("/api/v1", (api) => api.use(workspaces).use(mocks).use(logs));

export default app;
export type App = typeof app;
