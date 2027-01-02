/** `npm run perf:api`: endpoint latency, and the query plan behind each endpoint. */
import { connect, ms, percentile, startApi, writeReport } from './common';

const WARMUP = 20;
const REQUESTS = 300;

const database = connect();
const { pool } = database;
const api = await startApi(database);
const base = `${api.url}/api/v1/projects/${api.projectId}`;

interface Statement {
  text: string;
  values: unknown[];
}

// Keeps what the app really sends, so the plans are for its queries and not for copies.
let recording: Statement[] | undefined;
const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
pool.query = ((...args: unknown[]) => {
  const [first, values] = args;
  const text = typeof first === 'string' ? first : (first as { text: string }).text;
  recording?.push({ text, values: (values as unknown[] | undefined) ?? [] });
  return query(...args);
}) as typeof pool.query;

async function get(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${api.token}` } });
  if (!res.ok) throw new Error(`${String(res.status)} from ${url}`);
  return res.json();
}

const firstPage = (await get(`${base}/events`)) as { nextCursor: unknown };
const scenarios = [
  { name: 'Timeline, first page', url: `${base}/events`, plan: /from "events"/ },
  {
    name: 'Timeline, second page',
    url: `${base}/events?cursor=${String(firstPage.nextCursor)}`,
    plan: /from "events"/,
  },
  {
    name: 'Search, common words',
    url: `${base}/issues?q=login%20timeout`,
    plan: /websearch_to_tsquery/,
  },
  // One matching issue: here walking by date would read almost the whole project.
  { name: 'Search, rare word', url: `${base}/issues?q=12344`, plan: /websearch_to_tsquery/ },
  { name: 'Board (one column query shown)', url: `${base}/board`, plan: /order by .*"board_rank"/ },
];

const table: string[] = [];
const plans: string[] = [];
for (const { name, url, plan } of scenarios) {
  for (let i = 0; i < WARMUP; i += 1) await get(url);
  const times: number[] = [];
  for (let i = 0; i < REQUESTS; i += 1) {
    const started = performance.now();
    await get(url);
    times.push(performance.now() - started);
  }
  table.push(`| ${name} | ${ms(percentile(times, 50))} | ${ms(percentile(times, 95))} |`);

  recording = [];
  await get(url);
  const statement = recording.find((entry) => plan.test(entry.text));
  recording = undefined;
  if (!statement) throw new Error(`No query matched for ${name}`);
  const { rows } = await pool.query<{ 'QUERY PLAN': string }>(
    `explain (analyze, buffers) ${statement.text}`,
    statement.values,
  );
  plans.push(
    `## ${name}\n\n\`\`\`sql\n${statement.text}\n\`\`\`\n\n\`\`\`\n${rows.map((row) => row['QUERY PLAN']).join('\n')}\n\`\`\``,
  );
}

const version = await pool.query<{ server_version: string }>('show server_version');
const intro = `PostgreSQL ${version.rows[0]?.server_version ?? '?'}, 20,000 issues and 100,000 events in 4 projects.`;
await writeReport(
  'api',
  'Endpoint latency',
  `${intro} ${String(REQUESTS)} requests per endpoint, one at a time, after ${String(WARMUP)} to warm up.\n\n| Endpoint | p50 | p95 |\n| --- | --- | --- |\n${table.join('\n')}`,
);
await writeReport('explain', 'Query plans', `${intro}\n\n${plans.join('\n\n')}`);

api.server.closeAllConnections();
api.server.close();
await pool.end();
