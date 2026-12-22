interface DatabaseErrorFields {
  code?: unknown;
  constraint?: unknown;
  table?: unknown;
}

/**
 * Drizzle puts query parameter values in the error message, and pg puts row values in `detail`.
 * Neither may reach the logs, so keep only fields that cannot contain user data.
 */
export function toLogSafeError(err: unknown): unknown {
  if (!(err instanceof Error)) return err;
  const isQueryError = 'query' in err && 'params' in err;
  const isPgError = 'severity' in err && 'code' in err;
  if (!isQueryError && !isPgError) return err;

  const source =
    isQueryError && typeof err.cause === 'object' && err.cause !== null ? err.cause : err;
  const { code, constraint, table } = source as DatabaseErrorFields;
  const safe = new Error('Database query failed');
  safe.name = 'DatabaseError';
  return Object.assign(safe, {
    code,
    constraint,
    table,
    query: 'query' in err ? err.query : undefined,
  });
}
