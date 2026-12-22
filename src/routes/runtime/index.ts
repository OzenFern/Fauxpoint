import { Elysia } from "elysia";
import { buildMockResponse } from "@/routes/runtime/response.ts";
import { serveMock } from "@/routes/runtime/service.ts";
import { RuntimeErrorResponse } from "@/routes/runtime/model.ts";

const RUNTIME_PATH_PREFIX = "/m/";

// The workspace slug is `[a-z0-9-]` only, so the remainder of the pathname
// after `/m/<slug>` is the mock-relative path (`""` means `/`).
const mockPath = (url: string, slug: string): string => {
  const pathname = new URL(url).pathname;
  const remainder = pathname.slice(`${RUNTIME_PATH_PREFIX}${slug}`.length);
  return remainder === "" ? "/" : remainder;
};

const handleRuntimeRequest = async ({
  params,
  request,
}: {
  params: { workspaceSlug: string };
  request: Request;
}) => {
  const mock = await serveMock({
    slug: params.workspaceSlug,
    method: request.method.toUpperCase(),
    path: mockPath(request.url, params.workspaceSlug),
    credential: request.headers.get("x-runtime-key"),
  });

  return buildMockResponse(mock);
};

const runtime = new Elysia({ name: "runtime" })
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
