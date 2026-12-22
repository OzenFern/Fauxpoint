import { and, eq } from "drizzle-orm";
import { db } from "@db/index.ts";
import { mocks } from "@db/schema/mocks.ts";
import { workspaces } from "@db/schema/workspaces.ts";
import { verifyRuntimeCredential } from "@/libs/runtime-credentials.ts";
import {
  runtimeMockNotFound,
  runtimeUnauthorized,
  runtimeWorkspaceNotFound,
} from "@/routes/runtime/errors.ts";
import { matchMock } from "@/routes/runtime/matcher.ts";
import type { ServedMock } from "@/routes/runtime/model.ts";

export type RuntimeRequest = {
  slug: string;
  method: string;
  path: string;
  credential: string | null;
};

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const serveMock = async (
  request: RuntimeRequest,
): Promise<ServedMock> => {
  const [workspace] = await db
    .select({
      id: workspaces.id,
      accessMode: workspaces.accessMode,
      runtimeKeyHash: workspaces.runtimeKeyHash,
    })
    .from(workspaces)
    .where(eq(workspaces.slug, request.slug))
    .limit(1);

  if (!workspace) {
    throw runtimeWorkspaceNotFound();
  }

  if (
    workspace.accessMode === "private" &&
    !verifyRuntimeCredential(request.credential, workspace.runtimeKeyHash)
  ) {
    throw runtimeUnauthorized(workspace.id);
  }

  const candidates = await db
    .select({
      id: mocks.id,
      method: mocks.method,
      path: mocks.path,
      statusCode: mocks.statusCode,
      headers: mocks.headers,
      body: mocks.body,
      delayMs: mocks.delayMs,
    })
    .from(mocks)
    .where(and(eq(mocks.workspaceId, workspace.id), eq(mocks.enabled, true)));

  const match = matchMock(candidates, request.method, request.path);
  if (!match) {
    throw runtimeMockNotFound(workspace.id);
  }

  const mock = match.route;

  if (mock.delayMs > 0) {
    await delay(mock.delayMs);
  }

  return {
    id: mock.id,
    workspaceId: workspace.id,
    statusCode: mock.statusCode,
    headers: mock.headers,
    body: mock.body,
  };
};
