import type { Pool } from 'pg';
import type { ReadinessCheck } from '../modules/health';

export function createDatabaseReadinessCheck(pool: Pool): ReadinessCheck {
  return {
    name: 'database',
    check: async () => {
      await pool.query('select 1');
    },
  };
}
