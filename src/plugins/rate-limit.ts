import { rateLimit } from "elysia-rate-limit";
import { AppError } from "@/libs/errors.ts";

const WINDOW_MS = 60_000;
const DEFAULT_MAX = 300;

// Requests are keyed by workspace slug + client IP so one
// consumer cannot exhaust another workspace's budget.
export const runtimeRateLimit = rateLimit({
  scoping: "plugin",
  duration: WINDOW_MS,
  max: () => Number(process.env.RUNTIME_RATE_LIMIT_MAX ?? DEFAULT_MAX),
  generator: (request, server) => {
    const slug = new URL(request.url).pathname.split("/")[2] ?? "";
    return `${slug}:${server?.requestIP(request)?.address ?? ""}`;
  },

  errorResponse: new AppError(429, "rate_limited", "Rate limit exceeded"),
});
