import { Elysia } from "elysia";
import { checkReadiness, getLive } from "@/routes/health/service.ts";
import { LiveResponse, ReadyResponse } from "@/routes/health/model.ts";

const health = new Elysia({ prefix: "/health", name: "health" })
  .guard({ schema: "merge", detail: { tags: ["Health"] } })
  .get(
    "/live",
    {
      detail: {
        summary: "Liveness probe",
        description: "Returns process liveness. Does not check dependencies.",
      },
      response: LiveResponse,
    },
    getLive,
  )
  .get(
    "/ready",
    {
      detail: {
        summary: "Readiness probe",
        description:
          "Returns readiness, including a database connectivity check. Responds 503 when not ready.",
      },
      response: { 200: ReadyResponse, 503: ReadyResponse },
    },
    checkReadiness,
  );

export default health;
