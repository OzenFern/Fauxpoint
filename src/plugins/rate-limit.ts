import { Elysia } from "elysia";
import { rateLimit } from "elysia-rate-limit";

export const rateLimitPlugin = new Elysia({
  name: "rate-limit",
}).use(
  rateLimit({
    duration: 60_000,
    max: 120,

    skip: (request) => {
      const pathname = new URL(request.url).pathname;
      return pathname.startsWith("/health");
    },
  }),
);
