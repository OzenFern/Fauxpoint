import { Elysia } from "elysia";
import { logger } from "@/libs/logger.ts";

// LOG_REQUESTS=0 silences the per-request access log (used by the k6 runner's
// throwaway server, which would otherwise flood the log files).
const LOG_REQUESTS = process.env.LOG_REQUESTS !== "0";

// Logs every request once at the fetch boundary, where the final Response
// (and therefore the real status code) is visible.
export const requestLogPlugin = new Elysia({ name: "request-logger" }).wrap(
  (handler) =>
    async (request: Request, ...args: unknown[]) => {
      if (!LOG_REQUESTS) {
        return handler(request, ...args);
      }

      const start = performance.now();
      const response = await handler(request, ...args);

      const level =
        response.status >= 500
          ? "error"
          : response.status >= 400
            ? "warn"
            : "info";

      logger[level](
        {
          method: request.method,
          path: new URL(request.url).pathname,
          status: response.status,
          responseTime: Math.round(performance.now() - start),
        },
        "Request completed",
      );

      return response;
    },
);
