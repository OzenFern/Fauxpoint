import { and, eq } from "drizzle-orm";
import { db } from "@db/index.ts";
import { rethrowUniqueViolation } from "@db/errors.ts";
import { mocks } from "@db/schema/mocks.ts";
import { workspaces } from "@db/schema/workspaces.ts";
import { workspaceNotFound } from "@/routes/workspaces/errors.ts";
import { mockNotFound, mockRouteConflict } from "@/routes/mocks/errors.ts";
import type {
  CreateMockBody,
  MockResponse,
  UpdateMockBody,
} from "@/routes/mocks/model.ts";
import { normalizeResponseHeaders } from "@/routes/mocks/validation.ts";

type MockRow = typeof mocks.$inferSelect;

const toMockResponse = (row: MockRow): MockResponse => ({
  id: row.id,
  method: row.method,
  path: row.path,
  statusCode: row.statusCode,
  headers: row.headers,
  body: row.body,
  delayMs: row.delayMs,
  enabled: row.enabled,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const byId = (workspaceId: string, mockId: string) =>
  and(eq(mocks.id, mockId), eq(mocks.workspaceId, workspaceId));

const assertWorkspaceOwned = async (
  userId: string,
  workspaceId: string,
): Promise<void> => {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .limit(1);

  if (!workspace) throw workspaceNotFound();
};

export const createMock = async (
  userId: string,
  workspaceId: string,
  payload: CreateMockBody,
): Promise<MockResponse> => {
  await assertWorkspaceOwned(userId, workspaceId);

  const [mock] = await db
    .insert(mocks)
    .values({
      workspaceId,
      method: payload.method,
      path: payload.path,
      statusCode: payload.statusCode,
      headers: normalizeResponseHeaders(payload.headers ?? {}),
      body: payload.body,
      delayMs: payload.delayMs ?? 0,
      enabled: payload.enabled ?? true,
    })
    .onConflictDoNothing({
      target: [mocks.workspaceId, mocks.method, mocks.path],
    })
    .returning();

  if (!mock) throw mockRouteConflict();
  return toMockResponse(mock);
};

export const listMocks = async (
  userId: string,
  workspaceId: string,
): Promise<MockResponse[]> => {
  await assertWorkspaceOwned(userId, workspaceId);

  const rows = await db
    .select()
    .from(mocks)
    .where(eq(mocks.workspaceId, workspaceId))
    .orderBy(mocks.createdAt, mocks.method, mocks.path);

  return rows.map(toMockResponse);
};

export const getMock = async (
  userId: string,
  workspaceId: string,
  mockId: string,
): Promise<MockResponse> => {
  await assertWorkspaceOwned(userId, workspaceId);

  const [mock] = await db
    .select()
    .from(mocks)
    .where(byId(workspaceId, mockId))
    .limit(1);

  if (!mock) throw mockNotFound();
  return toMockResponse(mock);
};

export const updateMock = async (
  userId: string,
  workspaceId: string,
  mockId: string,
  payload: UpdateMockBody,
): Promise<MockResponse> => {
  await assertWorkspaceOwned(userId, workspaceId);

  const [mock] = await db
    .update(mocks)
    .set({
      ...payload,
      headers: payload.headers && normalizeResponseHeaders(payload.headers),
      updatedAt: new Date(),
    })
    .where(byId(workspaceId, mockId))
    .returning()
    .catch(rethrowUniqueViolation(mockRouteConflict));

  if (!mock) throw mockNotFound();
  return toMockResponse(mock);
};

export const deleteMock = async (
  userId: string,
  workspaceId: string,
  mockId: string,
): Promise<void> => {
  await assertWorkspaceOwned(userId, workspaceId);

  const [deleted] = await db
    .delete(mocks)
    .where(byId(workspaceId, mockId))
    .returning({ id: mocks.id });

  if (!deleted) throw mockNotFound();
};
