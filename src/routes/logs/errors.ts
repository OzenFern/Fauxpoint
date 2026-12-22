import { AppError } from "@/libs/errors.ts";

export class LogNotFoundError extends AppError {
  constructor() {
    super(404, "log_not_found", "Log entry not found");
  }
}

export const logNotFound = () => new LogNotFoundError();
