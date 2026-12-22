import { PARAM_PATH_SEGMENT_PATTERN } from "@/routes/mocks/validation.ts";

export type MatchableRoute = {
  method: string;
  path: string;
};

export type RouteMatch<T extends MatchableRoute> = {
  route: T;
  params: Record<string, string>;
};

// Ensures a leading slash, collapses repeated slashes and drops the trailing one (except for root "/").
export const normalizeRequestPath = (path: string): string =>
  `/${path}`.replace(/\/+/g, "/").replace(/(.)\/$/, "$1");

const toSegments = (path: string): string[] =>
  path === "/" ? [] : path.slice(1).split("/");

const matchSegments = (
  patterns: readonly string[],
  segments: readonly string[],
): Record<string, string> | null => {
  if (patterns.length !== segments.length) return null;

  const params: Record<string, string> = {};

  for (const [index, pattern] of patterns.entries()) {
    const segment = segments[index]!;
    const name = PARAM_PATH_SEGMENT_PATTERN.exec(pattern)?.[1];

    if (name) params[name] = segment;
    else if (pattern !== segment) return null;
  }

  return params;
};

export const matchMock = <T extends MatchableRoute>(
  candidates: readonly T[],
  method: string,
  path: string,
): RouteMatch<T> | undefined => {
  const segments = toSegments(normalizeRequestPath(path));
  let best: (RouteMatch<T> & { paramCount: number }) | undefined;

  for (const route of candidates) {
    if (route.method !== method) continue;

    const patterns = toSegments(route.path);
    const params = matchSegments(patterns, segments);
    if (!params) continue;

    const paramCount = patterns.filter((p) =>
      PARAM_PATH_SEGMENT_PATTERN.test(p),
    ).length;

    // Fewest params wins; path order breaks ties so matching is deterministic.
    if (
      !best ||
      paramCount < best.paramCount ||
      (paramCount === best.paramCount && route.path < best.route.path)
    ) {
      best = { route, params, paramCount };
    }
  }

  return best && { route: best.route, params: best.params };
};
