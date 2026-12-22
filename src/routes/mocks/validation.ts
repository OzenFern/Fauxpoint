export const MAX_MOCK_PATH_LENGTH = 512;
export const MAX_MOCK_DELAY_MS = 5000;
export const MAX_RESPONSE_HEADERS = 30;
export const MAX_HEADER_NAME_LENGTH = 128;
export const MAX_HEADER_VALUE_LENGTH = 8192;

const STATIC_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9\-._~!$&'()+,;=@%]+$/;
export const PARAM_PATH_SEGMENT_PATTERN = /^:([A-Za-z_][A-Za-z0-9_]*)$/;
const PARAM_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HEADER_VALUE_PATTERN = /^[\t\x20-\x7e]*$/;

const FORBIDDEN_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "date",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "server",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

const hasValidPercentEncoding = (value: string): boolean => {
  for (let index = 0; index < value.length; index++) {
    if (value[index] !== "%") continue;

    const hex = value.slice(index + 1, index + 3);
    if (!/^[0-9A-Fa-f]{2}$/.test(hex)) return false;
    index += 2;
  }

  return true;
};

export const isSafeMockPath = (path: string): boolean => {
  if (
    path.length === 0 ||
    path.length > MAX_MOCK_PATH_LENGTH ||
    !path.startsWith("/") ||
    /[^\x21-\x7e]/.test(path)
  ) {
    return false;
  }

  if (path === "/") return true;
  if (path.endsWith("/")) return false;

  const paramNames = new Set<string>();

  for (const segment of path.slice(1).split("/")) {
    if (segment === "." || segment === "..") return false;

    const paramMatch = PARAM_PATH_SEGMENT_PATTERN.exec(segment);
    if (paramMatch) {
      const paramName = paramMatch[1];
      if (paramName === undefined || !PARAM_NAME_PATTERN.test(paramName)) {
        return false;
      }
      if (paramNames.has(paramName)) return false;
      paramNames.add(paramName);
      continue;
    }

    if (
      !STATIC_PATH_SEGMENT_PATTERN.test(segment) ||
      !hasValidPercentEncoding(segment)
    ) {
      return false;
    }
  }

  return true;
};

export const isSafeResponseHeaders = (
  headers: Record<string, string>,
): boolean => {
  const entries = Object.entries(headers);
  if (entries.length > MAX_RESPONSE_HEADERS) return false;

  const seenNames = new Set<string>();

  for (const [name, value] of entries) {
    const normalizedName = name.toLowerCase();

    if (
      name.length === 0 ||
      name.length > MAX_HEADER_NAME_LENGTH ||
      !HEADER_NAME_PATTERN.test(name) ||
      FORBIDDEN_RESPONSE_HEADERS.has(normalizedName) ||
      seenNames.has(normalizedName) ||
      value.length > MAX_HEADER_VALUE_LENGTH ||
      value !== value.trim() ||
      !HEADER_VALUE_PATTERN.test(value)
    ) {
      return false;
    }

    seenNames.add(normalizedName);
  }

  return true;
};

export const normalizeResponseHeaders = (
  headers: Record<string, string>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
