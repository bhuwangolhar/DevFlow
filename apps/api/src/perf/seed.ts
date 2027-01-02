/** `npm run perf:seed`: a fresh devflow_perf with 4 projects, 20,000 issues, 100,000 events. */
import { Client } from 'pg';
import { createDb, createPool } from '../db/client';
import { runMigrations } from '../db/run-migrations';
import { createProjectsService } from '../modules/projects';
import { createUsersService } from '../modules/users';
import { logger, OWNER_LOGIN, PERF_DATABASE, perfEnv } from './common';

const PROJECTS = 4;
const ISSUES = 20_000;
const EVENTS = 100_000;

const env = perfEnv();
const adminUrl = new URL(env.DATABASE_URL);
adminUrl.pathname = '/postgres';
const admin = new Client({ connectionString: adminUrl.toString() });
await admin.connect();
await admin.query(`drop database if exists ${PERF_DATABASE} with (force)`);
await admin.query(`create database ${PERF_DATABASE}`);
await admin.end();
await runMigrations(env.DATABASE_URL);

const pool = createPool({ connectionString: env.DATABASE_URL, max: 2, logger });
const db = createDb(pool);
const owner = await createUsersService(db).findOrCreateByGitHub({
  githubId: 1,
  login: OWNER_LOGIN,
  displayName: 'Performance owner',
  avatarUrl: null,
  email: null,
});
const projects = createProjectsService(db);
for (let i = 1; i <= PROJECTS; i += 1) {
  await projects.create(owner.id, {
    name: `Perf ${String(i)}`,
    slug: `perf-${String(i)}`,
    description: '',
    defaultBranch: 'main',
    repoUrl: null,
  });
}

// Rows are spread evenly over the projects and columns, and over the past year.
await pool.query(
  `with p as (select id, row_number() over (order by slug) - 1 as n from projects),
   s as (select id, project_id, row_number() over (partition by project_id order by position) - 1 as n,
                count(*) over (partition by project_id) as total from workflow_states),
   words as (select array['login','search','export','webhook','timeout','crash','board','avatar',
                          'token','review','merge','diff','email','mobile','dark','slow'] as w)
   insert into issues (project_id, number, title, body, state_id, priority, reporter_id,
                       board_rank, created_at, updated_at)
   select p.id, (g / $2) + 1,
          w[1 + g % 16] || ' ' || w[1 + (g / 16) % 16] || ' problem ' || g,
          'Steps to reproduce the ' || w[1 + (g / 7) % 16] || ' issue with ' || w[1 + (g / 3) % 16],
          s.id, (array['low','medium','high','urgent'])[1 + g % 4], $1,
          'a' || lpad(g::text, 8, '0'),
          now() - (($3 - g) * interval '26 minutes'), now()
   from generate_series(0, $3 - 1) as g
   cross join words
   join p on p.n = g % $2
   join s on s.project_id = p.id and s.n = (g / $2) % s.total`,
  [owner.id, PROJECTS, ISSUES],
);
await pool.query(
  `update project_counters c set last_number =
     (select coalesce(max(number), 0) from issues i where i.project_id = c.project_id)`,
);
await pool.query(
  `insert into events (project_id, actor_id, type, entity_type, entity_id, payload, created_at)
   select i.project_id, $1, 'issue.updated', 'issue', i.id,
          jsonb_build_object('number', i.number, 'title', i.title, 'fields', jsonb_build_array('title')),
          now() - (($2 - g) * interval '5 minutes')
   from generate_series(0, $2 - 1) as g
   join (select *, row_number() over (order by created_at, id) - 1 as n from issues) i
     on i.n = g % $3
   order by g`,
  [owner.id, EVENTS, ISSUES],
);
await pool.query('vacuum analyze');
await pool.end();
process.stdout.write(
  `Seeded ${PERF_DATABASE}: ${String(ISSUES)} issues and ${String(EVENTS)} events\n`,
);
