import {
  NotFound,
  ParseError,
  ValidationError,
  type ErrorContext,
} from "elysia";
import { logger } from "@/libs/logger.ts";
import { AppError } from "@/libs/errors.ts";

const errorBody = (code: string, message: string) => ({
  error: { code, message },
});

export const errorHandler = ({
  error,
  request,
  set,
}: ErrorContext & { error: unknown }) => {
  const path = new URL(request.url).pathname;

  const respond = (status: number, code: string, message: string) => {
    set.status = status;
    return errorBody(code, message);
  };

  if (error instanceof AppError) {
    logger.warn(
      {
        err: error,
        method: request.method,
        path,
        status: error.status,
        code: error.code,
      },
      "Application error",
    );

    set.status = error.status;

    return error.responseBody ?? errorBody(error.code, error.message);
  }

  // Response-schema violations are server bugs, not client errors.
  if (error instanceof ValidationError && error.type !== "response") {
    logger.warn(
      { err: error, method: request.method, path },
      "Request validation failed",
    );

    return respond(422, "validation_error", "Request validation failed");
  }

  if (error instanceof ParseError) {
    return respond(400, "invalid_request", "Malformed request body");
  }

  if (error instanceof NotFound) {
    return respond(404, "not_found", "Resource not found");
  }

  // Unexpected errors: never expose internal details.
  logger.error(
    {
      err: error,
      method: request.method,
      path,
    },
    "Unhandled request error",
  );

  return respond(500, "internal_server_error", "An unexpected error occurred.");
};
