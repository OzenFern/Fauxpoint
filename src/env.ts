const REQUIRED_VARIABLES = [
  "POSTGRES_URL",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
] as const;

const POSITIVE_INTEGER_VARIABLES = [
  "PORT",
  "MAX_REQUEST_BODY_SIZE",
  "RUNTIME_RATE_LIMIT_MAX",
] as const;

const LOG_LEVELS = new Set([
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
  "silent",
]);

const POSTGRES_URL_PATTERN = /^postgres(?:ql)?:\/\//;

type Env = Record<string, string | undefined>;

export function getEnvValidationErrors(env: Env = process.env): string[] {
  const errors: string[] = [];

  for (const name of REQUIRED_VARIABLES) {
    if (!env[name]?.trim()) {
      errors.push(`${name} is required`);
    }
  }

  const postgresUrl = env.POSTGRES_URL?.trim();
  if (postgresUrl && !POSTGRES_URL_PATTERN.test(postgresUrl)) {
    errors.push("POSTGRES_URL must be a postgresql:// or postgres:// URL");
  }

  const secret = env.BETTER_AUTH_SECRET?.trim();
  if (secret && secret.length < 32) {
    errors.push("BETTER_AUTH_SECRET must be at least 32 characters");
  }

  const authUrl = env.BETTER_AUTH_URL?.trim();
  if (authUrl) {
    try {
      const url = new URL(authUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        errors.push("BETTER_AUTH_URL must be an http:// or https:// URL");
      }
    } catch {
      errors.push("BETTER_AUTH_URL must be a valid URL");
    }
  }

  for (const name of POSITIVE_INTEGER_VARIABLES) {
    const raw = env[name]?.trim();
    if (!raw) continue;

    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) {
      errors.push(`${name} must be a positive integer`);
    }
  }

  if (env.HOSTNAME !== undefined && !env.HOSTNAME.trim()) {
    errors.push("HOSTNAME must not be empty");
  }

  const logLevel = env.LOG_LEVEL?.trim();
  if (logLevel && !LOG_LEVELS.has(logLevel)) {
    errors.push("LOG_LEVEL must be a valid pino log level");
  }

  const logRequests = env.LOG_REQUESTS?.trim();
  if (logRequests && logRequests !== "0" && logRequests !== "1") {
    errors.push("LOG_REQUESTS must be 0 or 1");
  }

  return errors;
}

export function validateEnv(env: Env = process.env): void {
  const errors = getEnvValidationErrors(env);
  if (errors.length === 0) return;

  throw new Error(
    `Invalid environment configuration:\n${errors.map((error) => `- ${error}`).join("\n")}`,
  );
}
