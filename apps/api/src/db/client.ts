import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Logger } from 'pino';

export interface PoolOptions {
  connectionString: string;
  max: number;
  logger: Logger;
}

export function createPool({ connectionString, max, logger }: PoolOptions): Pool {
  const pool = new Pool({
    connectionString,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  // Without this listener, a dropped idle connection (database restart) crashes the process.
  pool.on('error', (err) => {
    logger.error({ err }, 'Idle database connection error');
  });
  return pool;
}

export function createDb(pool: Pool) {
  return drizzle({ client: pool, casing: 'snake_case' });
}

export type Database = ReturnType<typeof createDb>;
