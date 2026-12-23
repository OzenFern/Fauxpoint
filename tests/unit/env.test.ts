import { describe, expect, it } from "bun:test";
import { getEnvValidationErrors, validateEnv } from "@/env.ts";

const validEnv = {
  POSTGRES_URL: "postgresql://fauxpoint:fauxpoint@localhost:5432/fauxpoint",
  BETTER_AUTH_SECRET: "a".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

describe("getEnvValidationErrors", () => {
  it("accepts a valid environment", () => {
    expect(getEnvValidationErrors(validEnv)).toEqual([]);
  });

  it("reports missing required variables", () => {
    expect(getEnvValidationErrors({})).toEqual([
      "POSTGRES_URL is required",
      "BETTER_AUTH_SECRET is required",
      "BETTER_AUTH_URL is required",
    ]);
  });

  it("rejects invalid required values without printing them", () => {
    const errors = getEnvValidationErrors({
      POSTGRES_URL: "mysql://localhost/db",
      BETTER_AUTH_SECRET: "short-secret",
      BETTER_AUTH_URL: "not-a-url",
    });

    expect(errors).toContain(
      "POSTGRES_URL must be a postgresql:// or postgres:// URL",
    );
    expect(errors).toContain(
      "BETTER_AUTH_SECRET must be at least 32 characters",
    );
    expect(errors).toContain("BETTER_AUTH_URL must be a valid URL");
    expect(errors.join("\n")).not.toContain("short-secret");
  });

  it("rejects invalid optional values", () => {
    const errors = getEnvValidationErrors({
      ...validEnv,
      PORT: "abc",
      MAX_REQUEST_BODY_SIZE: "-1",
      RUNTIME_RATE_LIMIT_MAX: "1.5",
      HOSTNAME: "",
      LOG_LEVEL: "verbose",
      LOG_REQUESTS: "yes",
    });

    expect(errors).toEqual([
      "PORT must be a positive integer",
      "MAX_REQUEST_BODY_SIZE must be a positive integer",
      "RUNTIME_RATE_LIMIT_MAX must be a positive integer",
      "HOSTNAME must not be empty",
      "LOG_LEVEL must be a valid pino log level",
      "LOG_REQUESTS must be 0 or 1",
    ]);
  });
});

describe("validateEnv", () => {
  it("does not throw for a valid environment", () => {
    expect(() => validateEnv(validEnv)).not.toThrow();
  });

  it("throws a startup error naming invalid variables", () => {
    expect(() => validateEnv({})).toThrow(
      /POSTGRES_URL is required[\s\S]*BETTER_AUTH_SECRET is required[\s\S]*BETTER_AUTH_URL is required/,
    );
  });
});
