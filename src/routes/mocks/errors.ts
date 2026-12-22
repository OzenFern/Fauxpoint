import { AppError } from "@/libs/errors.ts";

export type MockErrorCode = "mock_not_found" | "mock_route_conflict";

export class MockError extends AppError {
  constructor(status: number, code: MockErrorCode, message: string) {
    super(status, code, message);
  }
}

export const mockNotFound = () =>
  new MockError(404, "mock_not_found", "Mock not found");

export const mockRouteConflict = () =>
  new MockError(
    409,
    "mock_route_conflict",
    "A mock already exists for this method and path",
  );
