import type { PgTransactionConfig } from 'drizzle-orm/pg-core';
import type { Database } from '../db/client';

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type DbExecutor = Database | Transaction;

export type UnitOfWork = <T>(
  work: (tx: Transaction) => Promise<T>,
  config?: PgTransactionConfig,
) => Promise<T>;

export function createUnitOfWork(db: Database): UnitOfWork {
  return (work, config) => db.transaction(work, config);
}
