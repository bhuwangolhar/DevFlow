/** Run by sockets.ts as its own process, so its memory and CPU can be measured alone. */
import { createRealtime } from '../modules/realtime';
import { connect, logger, startApi } from './common';

const database = connect();
const api = await startApi(database);
const realtime = createRealtime({ server: api.server, db: database.db, env: database.env, logger });
await realtime.ready;

process.on('message', (message) => {
  if (message === 'stats') {
    const cpu = process.cpuUsage();
    process.send?.({ rss: process.memoryUsage.rss(), cpuMs: (cpu.user + cpu.system) / 1000 });
  }
  if (message === 'stop') {
    void realtime.close().then(() => process.exit(0));
  }
});
process.send?.({ url: api.url, token: api.token, projectId: api.projectId, userId: api.userId });
