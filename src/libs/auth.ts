import { betterAuth } from "better-auth";
import type { BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { apiKey } from "@better-auth/api-key";
import { openAPI, username } from "better-auth/plugins";
import { db } from "@db/index.ts";
import * as schema from "@/libs/db/schema/auth-schema.ts";

const csvEnv = (name: string) =>
  process.env[name]
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);

export function createAuth(additionalPlugins: BetterAuthPlugin[] = []) {
  return betterAuth({
    appName: "Fauxpoint",
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
    baseURL: process.env.BETTER_AUTH_URL,
    trustedOrigins: [
      process.env.BETTER_AUTH_URL,
      ...(csvEnv("TRUSTED_ORIGINS") ?? []),
    ].filter((origin): origin is string => Boolean(origin)),
    advanced: {
      ipAddress: {
        ipAddressHeaders: csvEnv("IP_ADDRESS_HEADERS") ?? ["x-forwarded-for"],
        trustedProxies: csvEnv("TRUSTED_PROXIES"),
      },
    },
    emailAndPassword: {
      enabled: true,
    },
    // Better Auth logs through its own console logger, not pino — honor the
    // same LOG_LEVEL=silent convention (used by the k6 runner).
    logger: {
      disabled: process.env.LOG_LEVEL === "silent",
    },
    rateLimit: {
      enabled: true,
      window: 10,
      max: 120,
      customRules: {
        "/sign-up/email": { window: 60, max: 3 },
        "/sign-in/email": { window: 10, max: 3 },
        "/sign-in/username": { window: 10, max: 3 },
        "/api-key/create": { window: 60, max: 10 },
      },
    },
    plugins: [
      openAPI(),
      apiKey({
        references: "user",
        defaultPrefix: "fp_live_",
        requireName: false,
        keyExpiration: {
          defaultExpiresIn: 60 * 60 * 24 * 90, // 90 days
        },
        permissions: {
          defaultPermissions: {},
        },
        enableSessionForAPIKeys: false,
        rateLimit: {
          enabled: true,
          timeWindow: 1000 * 60, // 1 minute
          maxRequests: 30,
        },
      }),
      username(),
      ...additionalPlugins,
    ],
  });
}

export const auth = createAuth();
