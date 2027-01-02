/** Drizzle wraps the pg error in `cause`. */
function hasPgCode(error: unknown, code: string): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === code;
}

export const isUniqueViolation = (error: unknown): boolean => hasPgCode(error, '23505');
export const isForeignKeyViolation = (error: unknown): boolean => hasPgCode(error, '23503');
