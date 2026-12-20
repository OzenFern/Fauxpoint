import { AppError } from "@/libs/errors.ts";
import type { ReadyResponse } from "@/routes/health/model.ts";

export class NotReadyError extends AppError {
  constructor(readonly readiness: ReadyResponse) {
    super(503, "service_not_ready", "Service is not ready", readiness);
  }
}
