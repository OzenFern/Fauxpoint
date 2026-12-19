import { betterAuth } from "better-auth";
import type { BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { apiKey } from "@better-auth/api-key";
import { openAPI, username } from "better-auth/plugins";
import { db } from "@db/index.ts";
import * as schema from "@/libs/db/schema/auth-schema.ts";

export function createAuth(additionalPlugins: BetterAuthPlugin[] = []) {
  return betterAuth({
    appName: "Fauxpoint",
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
    baseURL: process.env.BETTER_AUTH_URL,
    emailAndPassword: {
      enabled: true,
    },
    rateLimit: {
      enabled: true,
      window: 10,
      max: 120,
      customRules: {
        "/sign-up/email": { window: 60, max: 3 },
        "/sign-in/email": { window: 10, max: 3 },
      },
    },
    plugins: [
      openAPI(),
      apiKey({
        references: "user",
        defaultPrefix: "fp_live_",
        requireName: true,
        keyExpiration: {
          defaultExpiresIn: 60 * 60 * 24 * 90, // 90 days
        },
        permissions: {
          defaultPermissions: {},
        },
        enableSessionForAPIKeys: true,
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
