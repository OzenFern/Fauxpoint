import { Elysia } from "elysia";
import health from "@/routes/health";
import { authPlugin } from "@/plugins/auth.ts";
import openapi, { fromTypes } from "@elysia/openapi";
import { wrap } from "@bogeychan/elysia-logger";
import { logger } from "@/libs/logger.ts";

const app = new Elysia()
  .use(wrap(logger))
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
