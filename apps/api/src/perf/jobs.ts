/** `npm run perf:jobs`: queue throughput, and webhook delivery against a flaky receiver. */
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { recordEvent } from '../modules/events';
import { createJobQueue, createWorker, defineJob, enqueue, handleJob } from '../modules/jobs';
import { createWebhookJobHandlers } from '../modules/webhooks';
import { connect, listen, logger, startApi, writeReport } from './common';

const JOBS = 5_000;
const DELIVERIES = 200;

const database = connect();
const { env, pool, db } = database;
const api = await startApi(database);

const count = async (sql: string) =>
  (await pool.query<{ n: number }>(`select count(*)::int as n ${sql}`)).rows[0]?.n ?? 0;
const busy = () => count("from jobs where status in ('queued', 'running') and run_at <= now()");

const noop = defineJob({ type: 'perf.noop', schema: z.object({}) });
const throughput: string[] = [];
for (const concurrency of [2, 10]) {
  await pool.query('delete from jobs');
  await db.transaction(async (tx) => {
    for (let i = 0; i < JOBS; i += 1) await enqueue(tx, noop, {});
  });
  const worker = createWorker({
    queue: createJobQueue(db, 'perf'),
    handlers: [handleJob(noop, () => Promise.resolve())],
    logger,
    concurrency,
    pollMs: 50,
  });
  const started = performance.now();
  worker.start();
  while ((await busy()) > 0) await sleep(50);
  const seconds = (performance.now() - started) / 1000;
  await worker.stop();
  const done = await count("from jobs where status = 'succeeded'");
  if (done !== JOBS) throw new Error(`Only ${String(done)} jobs succeeded`);
  throughput.push(`| ${String(concurrency)} | ${String(Math.round(JOBS / seconds))} |`);
}

// A receiver that fails half the time, decided by a fixed sequence so runs compare.
let seed = 42;
const flaky = () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647 < 0.5;
};
const receiver = createServer((req, res) => {
  req.resume();
  req.on('end', () => res.writeHead(flaky() ? 500 : 200).end());
});
const receiverUrl = await listen(receiver);

await pool.query('delete from jobs');
await pool.query('delete from webhook_subscriptions');
const created = await fetch(`${api.url}/api/v1/projects/${api.projectId}/webhooks`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${api.token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ url: receiverUrl, eventTypes: ['issue.updated'] }),
});
if (created.status !== 201) throw new Error(`Webhook not created: ${String(created.status)}`);
for (let i = 0; i < DELIVERIES; i += 1) {
  await db.transaction((tx) =>
    recordEvent(tx, {
      type: 'issue.updated',
      projectId: api.projectId,
      actorId: api.userId,
      entityId: api.projectId,
      payload: { number: 1, title: 'perf', fields: ['title'] },
    }),
  );
}

const worker = createWorker({
  queue: createJobQueue(db, 'perf'),
  handlers: createWebhookJobHandlers(env, db),
  logger,
  pollMs: 50,
});
worker.start();
while ((await count("from webhook_deliveries where status = 'pending'")) > 0) {
  if ((await busy()) === 0) {
    // Skip the hours of backoff: the schedule itself is covered by the tests.
    await pool.query("update jobs set run_at = now() where status = 'queued'");
  }
  await sleep(50);
}
await worker.stop();

const first = await count("from webhook_deliveries where status = 'succeeded' and attempts = 1");
const succeeded = await count("from webhook_deliveries where status = 'succeeded'");
const dead = await count("from webhook_deliveries where status = 'dead'");
const { rows } = await pool.query<{ n: number }>(
  'select sum(attempts)::int as n from webhook_deliveries',
);

await writeReport(
  'jobs',
  'Job queue and webhooks',
  `## Throughput\n\n${String(JOBS)} jobs that do nothing, so this is the cost of the queue itself. One worker process, pool of ${String(env.DB_POOL_MAX)}. Production runs with concurrency 2.\n\n| Concurrency | Jobs per second |\n| --- | --- |\n${throughput.join('\n')}\n\n## Webhook retries\n\n${String(DELIVERIES)} deliveries to a receiver that answers 500 to half of all requests. The waits between retries were skipped.\n\n- Delivered on the first attempt: ${String(first)}\n- Delivered in the end: ${String(succeeded)} of ${String(DELIVERIES)}\n- Dead: ${String(dead)}\n- Requests sent: ${String(rows[0]?.n ?? 0)}`,
);

receiver.closeAllConnections();
receiver.close();
api.server.closeAllConnections();
api.server.close();
await pool.end();
