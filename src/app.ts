import { Elysia } from "elysia";
import health from "@/routes/health";
import { authPlugin } from "@/plugins/auth.ts";
import { rateLimitPlugin } from "@/plugins/rate-limit.ts";
import openapi, { fromTypes } from "@elysia/openapi";

const app = new Elysia()
  .use(rateLimitPlugin)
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
