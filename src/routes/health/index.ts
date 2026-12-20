import { Elysia } from "elysia";
import { checkReadiness, getLive } from "@/routes/health/service.ts";
import { LiveResponse, ReadyResponse } from "@/routes/health/model.ts";

const health = new Elysia({ prefix: "/health" })
  .get("/live", { response: LiveResponse }, getLive)
  .get(
    "/ready",
    { response: { 200: ReadyResponse, 503: ReadyResponse } },
    checkReadiness,
  );

export default health;
