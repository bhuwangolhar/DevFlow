/** `npm run perf:sockets`: many clients on one project, and how long an event takes to reach all. */
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { SOCKET_PATH, type SubscribeAck } from '@devflow/shared';
import { io, type Socket } from 'socket.io-client';
import { recordEvent } from '../modules/events';
import { connect, ms, percentile, writeReport } from './common';

const CLIENTS = 500;
const BATCH = 50;
const EVENTS = 20;

const { pool, db } = connect();
const server = fork(fileURLToPath(new URL('./socket-server.ts', import.meta.url)), {
  execArgv: ['--import', 'tsx'],
});

async function nextMessage<T>(): Promise<T> {
  const [message] = (await once(server, 'message')) as [T];
  return message;
}
const stats = () => {
  const reply = nextMessage<{ rss: number; cpuMs: number }>();
  server.send('stats');
  return reply;
};

const ready = await nextMessage<{
  url: string;
  token: string;
  projectId: string;
  userId: string;
}>();
const idle = await stats();

let received: number[] = [];
const sockets: Socket[] = [];

async function join(): Promise<void> {
  const socket = io(ready.url, {
    path: SOCKET_PATH,
    transports: ['websocket'],
    auth: { token: ready.token },
    reconnection: false,
  });
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  const ack = (await socket.emitWithAck('subscribe', {
    projectId: ready.projectId,
  })) as SubscribeAck;
  if (!ack.ok) throw new Error(`Subscribe failed: ${ack.code}`);
  socket.on('event', () => received.push(performance.now()));
}

for (let i = 0; i < CLIENTS; i += BATCH) {
  await Promise.all(Array.from({ length: Math.min(BATCH, CLIENTS - i) }, join));
}
await sleep(2_000);
const connected = await stats();

const latencies: number[] = [];
const last: number[] = [];
for (let i = 0; i < EVENTS; i += 1) {
  received = [];
  const started = performance.now();
  await db.transaction((tx) =>
    recordEvent(tx, {
      type: 'issue.updated',
      projectId: ready.projectId,
      actorId: ready.userId,
      entityId: ready.projectId,
      payload: { number: 1, title: 'perf', fields: ['title'] },
    }),
  );
  while (received.length < CLIENTS) {
    if (performance.now() - started > 10_000) {
      throw new Error(`Only ${String(received.length)} clients received event ${String(i)}`);
    }
    await sleep(5);
  }
  latencies.push(...received.map((at) => at - started));
  last.push(Math.max(...received) - started);
}
const after = await stats();
const megabytes = (bytes: number) => `${(bytes / 2 ** 20).toFixed(0)} MB`;

await writeReport(
  'sockets',
  'Concurrent WebSocket connections',
  `One API process, ${String(CLIENTS)} clients subscribed to one project, ${String(EVENTS)} events sent one at a time. All ${String(latencies.length)} deliveries arrived.\n\n| Measure | Value |\n| --- | --- |\n| Server memory (RSS), no clients | ${megabytes(idle.rss)} |\n| Server memory, ${String(CLIENTS)} clients | ${megabytes(connected.rss)} |\n| Write to delivery, p50 | ${ms(percentile(latencies, 50))} |\n| Write to delivery, p95 | ${ms(percentile(latencies, 95))} |\n| Write to the last client, median | ${ms(percentile(last, 50))} |\n| Server CPU per event | ${ms((after.cpuMs - connected.cpuMs) / EVENTS)} |\n\nThe clients ran on the same machine and there was no network between them.`,
);

for (const socket of sockets) socket.disconnect();
server.send('stop');
await once(server, 'exit');
await pool.end();
