import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const RUNTIME_CREDENTIAL_PREFIX = "fp_rt_";
const RUNTIME_CREDENTIAL_BYTES = 32;

const sha256 = (value: string): Buffer =>
  createHash("sha256").update(value).digest();

export const generateRuntimeCredential = (): string =>
  `${RUNTIME_CREDENTIAL_PREFIX}${randomBytes(RUNTIME_CREDENTIAL_BYTES).toString("base64url")}`;

export const hashRuntimeCredential = (credential: string): string =>
  sha256(credential).toString("hex");

export const verifyRuntimeCredential = (
  credential: string | null | undefined,
  expectedHash: string | null,
): boolean => {
  if (!credential || !expectedHash) return false;

  const expected = Buffer.from(expectedHash, "hex");
  return (
    expected.length === RUNTIME_CREDENTIAL_BYTES &&
    timingSafeEqual(sha256(credential), expected)
  );
};
