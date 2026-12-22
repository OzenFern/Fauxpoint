import { sql } from "drizzle-orm";
import {
  bigserial,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { mocks } from "./mocks";
import { workspaces } from "./workspaces";

export const requestLogs = pgTable(
  "request_logs",
  {
    id: bigserial("id", { mode: "bigint" }).primaryKey(),

    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),

    mockId: uuid("mock_id").references(() => mocks.id, {
      onDelete: "set null",
    }),

    method: text("method").notNull(),

    path: text("path").notNull(),

    statusCode: integer("status_code").notNull(),

    responseTimeMs: integer("response_time_ms").notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("request_logs_workspace_created_idx").on(
      table.workspaceId,
      table.createdAt,
    ),

    index("request_logs_workspace_method_idx").on(
      table.workspaceId,
      table.method,
    ),

    index("request_logs_workspace_status_idx").on(
      table.workspaceId,
      table.statusCode,
    ),

    check(
      "request_logs_status_code_check",
      sql`${table.statusCode} BETWEEN 100 AND 599`,
    ),

    check(
      "request_logs_response_time_ms_check",
      sql`${table.responseTimeMs} >= 0`,
    ),

    check(
      "request_logs_path_check",
      sql`${table.path} LIKE '/%' AND position('?' in ${table.path}) = 0 AND position('#' in ${table.path}) = 0`,
    ),
  ],
);
