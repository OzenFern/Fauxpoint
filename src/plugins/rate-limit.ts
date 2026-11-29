import { Elysia } from "elysia";
import { rateLimit } from "elysia-rate-limit";

type Bucket = "health" | "openapi" | "default";

const MAX: Record<Bucket, number> = {
  health: 600,
  openapi: 75,
  default: 120,
};

function bucketOf(request: Request): Bucket {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/health")) return "health";
  if (pathname === "/openapi" || pathname.startsWith("/openapi/"))
    return "openapi";
  return "default";
}

export const rateLimitPlugin = new Elysia({ name: "rate-limit" }).use(
  rateLimit({
    duration: 60_000,
    max: (_key, request) => MAX[bucketOf(request)],
    generator: (request, server) =>
      `${bucketOf(request)}:${server?.requestIP(request)?.address ?? ""}`,
  }),
);
