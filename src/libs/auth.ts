import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { db } from "@db/index.ts";
import * as schema from "@/libs/db/schema/auth-schema.ts";
import { openAPI } from "better-auth/plugins";

export const auth = betterAuth({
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
  plugins: [openAPI()],
});
