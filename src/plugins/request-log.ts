import { Elysia } from "elysia";
import { wrap } from "@bogeychan/elysia-logger";
import { logger } from "@/libs/logger.ts";

// Logs every request once at the fetch boundary, where the final Response —
// and therefore the real status code — is visible. The elysia-logger plugin
// only adds detail for thrown errors on top of this.
export const requestLogPlugin = new Elysia()
  .wrap((handler) => {
    return async (request: Request, ...args: unknown[]) => {
      const start = performance.now();
      const response = await handler(request, ...args);
      const responseTime = Math.round(performance.now() - start);

      // NOTE: keep `method`/`path` key names — a top-level `url` + `method`
      // pair is mistaken for a Request by the elysia-logger formatters.
      const url = new URL(request.url);
      const entry = {
        method: request.method,
        path: url.pathname,
        status: response.status,
        responseTime,
      };

      if (response.status >= 500) {
        logger.error(entry, "Request completed");
      } else if (response.status >= 400) {
        logger.warn(entry, "Request completed");
      } else {
        logger.info(entry, "Request completed");
      }

      return response;
    };
  })
  .use(
    wrap(logger, {
      autoLogging: {
        ignore: (ctx) => !(ctx as { isError: boolean }).isError,
      },
    }),
  );
