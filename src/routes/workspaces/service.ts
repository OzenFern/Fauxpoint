import { and, eq } from "drizzle-orm";
import { db } from "@db/index.ts";
import { workspaces } from "@db/schema/workspaces.ts";
import {
  workspaceNotFound,
  workspaceSlugConflict,
} from "@/routes/workspaces/errors.ts";
import type {
  CreateWorkspaceBody,
  RuntimeCredentialResponse,
  UpdateWorkspace,
  WorkspaceResponse,
} from "@/routes/workspaces/model.ts";

type WorkspaceRow = typeof workspaces.$inferSelect;

const RUNTIME_CREDENTIAL_PREFIX = "fp_rt_";

const toWorkspaceResponse = (row: WorkspaceRow): WorkspaceResponse => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  accessMode: row.accessMode,
  hasRuntimeCredential: row.runtimeKeyHash !== null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const findOwnedWorkspace = async (
  userId: string,
  workspaceId: string,
): Promise<WorkspaceRow | undefined> => {
  const [row] = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .limit(1);

  return row;
};

const isSlugTaken = async (slug: string): Promise<boolean> => {
  const [row] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.slug, slug))
    .limit(1);

  return row !== undefined;
};

const generateRuntimeCredential = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `${RUNTIME_CREDENTIAL_PREFIX}${Buffer.from(bytes).toString("base64url")}`;
};

const hashRuntimeCredential = async (credential: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(credential),
  );

  return Buffer.from(digest).toString("hex");
};

export const createWorkspace = async (
  userId: string,
  payload: CreateWorkspaceBody,
): Promise<WorkspaceResponse> => {
  const [row] = await db
    .insert(workspaces)
    .values({
      userId,
      name: payload.name,
      slug: payload.slug,
      accessMode: payload.accessMode,
    })
    .onConflictDoNothing({
      target: workspaces.slug,
    })
    .returning();

  if (!row) {
    throw workspaceSlugConflict();
  }

  return toWorkspaceResponse(row);
};

export const listWorkspaces = async (
  userId: string,
): Promise<WorkspaceResponse[]> => {
  const rows = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.userId, userId))
    .orderBy(workspaces.createdAt);

  return rows.map(toWorkspaceResponse);
};

export const getWorkspace = async (
  userId: string,
  workspaceId: string,
): Promise<WorkspaceResponse> => {
  const row = await findOwnedWorkspace(userId, workspaceId);
  if (!row) {
    throw workspaceNotFound();
  }
  return toWorkspaceResponse(row);
};

export const updateWorkspace = async (
  userId: string,
  workspaceId: string,
  payload: UpdateWorkspace,
): Promise<WorkspaceResponse> => {
  const existing = await findOwnedWorkspace(userId, workspaceId);
  if (!existing) {
    throw workspaceNotFound();
  }

  if (
    payload.slug !== undefined &&
    payload.slug !== existing.slug &&
    (await isSlugTaken(payload.slug))
  ) {
    throw workspaceSlugConflict();
  }

  const [row] = await db
    .update(workspaces)
    .set({
      name: payload.name,
      slug: payload.slug,
      accessMode: payload.accessMode,
      updatedAt: new Date(),
    })
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .returning();

  if (!row) {
    throw workspaceNotFound();
  }

  return toWorkspaceResponse(row);
};

export const deleteWorkspace = async (
  userId: string,
  workspaceId: string,
): Promise<void> => {
  const [row] = await db
    .delete(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .returning({ id: workspaces.id });

  if (!row) {
    throw workspaceNotFound();
  }
};

export const rotateRuntimeCredential = async (
  userId: string,
  workspaceId: string,
): Promise<RuntimeCredentialResponse> => {
  const existing = await findOwnedWorkspace(userId, workspaceId);
  if (!existing) {
    throw workspaceNotFound();
  }

  const credential = generateRuntimeCredential();
  const runtimeKeyHash = await hashRuntimeCredential(credential);

  await db
    .update(workspaces)
    .set({ runtimeKeyHash, updatedAt: new Date() })
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)));

  return { credential };
};
