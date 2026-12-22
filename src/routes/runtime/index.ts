import { Elysia } from "elysia";
import { buildMockResponse } from "@/routes/runtime/response.ts";
import { serveMock } from "@/routes/runtime/service.ts";
import { RuntimeError } from "@/routes/runtime/errors.ts";
import { RuntimeErrorResponse } from "@/routes/runtime/model.ts";
import { recordRequestLog } from "@/routes/logs/service.ts";
import { runtimeRateLimit } from "@/plugins/rate-limit.ts";

type LogTarget = { workspaceId: string; mockId: string | null };

// The path after `/m/<slug>`; empty means "/".
const mockPath = (url: string, slug: string): string =>
  new URL(url).pathname.slice(`/m/${slug}`.length) || "/";

const handleRuntimeRequest = async ({
  params: { workspaceSlug: slug },
  request,
}: {
  params: { workspaceSlug: string };
  request: Request;
}) => {
  const method = request.method.toUpperCase();
  const path = mockPath(request.url, slug);
  const credential = request.headers.get("x-runtime-key");
  const startedAt = performance.now();

  const log = (target: LogTarget, statusCode: number): Promise<void> =>
    recordRequestLog({
      ...target,
      method,
      path,
      statusCode,
      responseTimeMs: Math.round(performance.now() - startedAt),
    });

  // Set once a mock resolves, so later failures can be attributed to it.
  let served: LogTarget | undefined;

  try {
    const mock = await serveMock({ slug, method, path, credential });
    served = { workspaceId: mock.workspaceId, mockId: mock.id };

    const response = buildMockResponse(mock);
    await log(served, response.status);
    return response;
  } catch (error) {
    // Unknown workspaces have no workspaceId, so they aren't logged.
    if (error instanceof RuntimeError && error.workspaceId) {
      await log({ workspaceId: error.workspaceId, mockId: null }, error.status);
    } else if (served) {
      await log(served, 500);
    }

    throw error;
  }
};

const runtime = new Elysia({ name: "runtime" })
  .use(runtimeRateLimit)
  .guard({
    detail: { tags: ["Runtime"] },
    response: {
      401: RuntimeErrorResponse,
      404: RuntimeErrorResponse,
    },
  })
  .all("/m/:workspaceSlug", handleRuntimeRequest)
  .all("/m/:workspaceSlug/*", handleRuntimeRequest);

export default runtime;
