const isUniqueViolation = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;

  const record = error as Record<string, unknown>;
  if (record.errno === "23505" || record.code === "23505") return true;

  return isUniqueViolation(record.cause);
};

export const rethrowUniqueViolation =
  (conflict: () => Error) =>
  (error: unknown): never => {
    if (isUniqueViolation(error)) throw conflict();
    throw error;
  };
