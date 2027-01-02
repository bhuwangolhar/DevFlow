// Run as a child process by the crash-recovery test: claims one job, then hangs until killed.
import { createDb, createPool } from '../db/client';
import { createJobQueue } from '../modules/jobs';
import { getTestDatabaseUrl } from './database-url';
import { buildSilentLogger } from './helpers';

const pool = createPool({
  connectionString: getTestDatabaseUrl(),
  max: 1,
  logger: buildSilentLogger(),
});
const job = await createJobQueue(createDb(pool), 'doomed-worker').claim();
process.stdout.write(job ? 'claimed\n' : 'nothing\n');
setInterval(() => undefined, 1000);
