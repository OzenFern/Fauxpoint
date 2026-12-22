import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { workspaces } from "./workspaces";

export const mocks = pgTable(
  "mocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),

    method: text("method")
      .$type<"GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS">()
      .notNull(),

    path: text("path").notNull(),

    statusCode: integer("status_code").notNull(),

    headers: jsonb("headers").$type<Record<string, string>>().notNull(),

    body: jsonb("body").$type<unknown>().notNull(),

    delayMs: integer("delay_ms").notNull().default(0),

    enabled: boolean("enabled").notNull().default(true),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("mocks_workspace_method_path_unique").on(
      table.workspaceId,
      table.method,
      table.path,
    ),

    check(
      "mocks_method_check",
      sql`${table.method} IN ('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS')`,
    ),

    check(
      "mocks_status_code_check",
      sql`${table.statusCode} BETWEEN 100 AND 599`,
    ),

    check("mocks_delay_ms_check", sql`${table.delayMs} BETWEEN 0 AND 5000`),

    check(
      "mocks_path_check",
      sql`${table.path} LIKE '/%' AND position('?' in ${table.path}) = 0 AND position('#' in ${table.path}) = 0`,
    ),
  ],
);
