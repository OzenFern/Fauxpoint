import { and, desc, eq, gte, lt, lte } from "drizzle-orm";
import { db } from "@db/index.ts";
import { requestLogs } from "@db/schema/request-logs.ts";
import { logger } from "@/libs/logger.ts";
import { assertWorkspaceOwned } from "@/routes/workspaces/service.ts";
import { logNotFound } from "@/routes/logs/errors.ts";
import type {
  LogEntryResponse,
  LogListQuery,
  LogListResponse,
} from "@/routes/logs/model.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

type RequestLogRow = typeof requestLogs.$inferSelect;

export type NewRequestLog = Omit<
  typeof requestLogs.$inferInsert,
  "id" | "createdAt"
>;

const toLogEntryResponse = (row: RequestLogRow): LogEntryResponse => ({
  id: row.id.toString(),
  mockId: row.mockId,
  method: row.method,
  path: row.path,
  statusCode: row.statusCode,
  responseTimeMs: row.responseTimeMs,
  createdAt: row.createdAt.toISOString(),
});

// Best-effort: a logging failure must never fail the runtime request it
// describes, so insert errors are reported through the application logger.
export const recordRequestLog = async (entry: NewRequestLog): Promise<void> => {
  try {
    await db.insert(requestLogs).values(entry);
  } catch (error) {
    logger.error(
      {
        err: error,
        workspaceId: entry.workspaceId,
        method: entry.method,
        path: entry.path,
        statusCode: entry.statusCode,
      },
      "Failed to record request log",
    );
  }
};

export const listLogs = async (
  userId: string,
  workspaceId: string,
  { limit = DEFAULT_LIMIT, cursor, method, status, from, to }: LogListQuery,
): Promise<LogListResponse> => {
  await assertWorkspaceOwned(userId, workspaceId);

  const pageSize = Math.min(limit, MAX_LIMIT);

  // Ids increase over time, so the cursor is just the last seen id.
  const rows = await db
    .select()
    .from(requestLogs)
    .where(
      and(
        eq(requestLogs.workspaceId, workspaceId),
        cursor ? lt(requestLogs.id, BigInt(cursor)) : undefined,
        method ? eq(requestLogs.method, method.toUpperCase()) : undefined,
        status !== undefined ? eq(requestLogs.statusCode, status) : undefined,
        from ? gte(requestLogs.createdAt, new Date(from)) : undefined,
        to ? lte(requestLogs.createdAt, new Date(to)) : undefined,
      ),
    )
    .orderBy(desc(requestLogs.id))
    .limit(pageSize + 1); // one extra row shows whether there's a next page

  const page = rows.slice(0, pageSize);

  return {
    logs: page.map(toLogEntryResponse),
    nextCursor:
      rows.length > pageSize ? (page.at(-1)?.id.toString() ?? null) : null,
  };
};

export const getLog = async (
  userId: string,
  workspaceId: string,
  logId: string,
): Promise<LogEntryResponse> => {
  await assertWorkspaceOwned(userId, workspaceId);

  const [row] = await db
    .select()
    .from(requestLogs)
    .where(
      and(
        eq(requestLogs.id, BigInt(logId)),
        eq(requestLogs.workspaceId, workspaceId),
      ),
    )
    .limit(1);

  if (!row) throw logNotFound();
  return toLogEntryResponse(row);
};
