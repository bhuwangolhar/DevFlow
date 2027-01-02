import type { Board, Issue, Project } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { insertionIndex, MAX_RANK_LENGTH, planPlacement } from './board';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

async function setup(cards: number) {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const owner = await createTestUser(database.db, 'owner');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', owner.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const post = (path: string, body: object) =>
    request(app).post(`${base}${path}`).set('Authorization', owner.auth).send(body);
  const board = async () =>
    (await request(app).get(`${base}/board`).set('Authorization', owner.auth).expect(200))
      .body as Board;
  const issues: Issue[] = [];
  for (let i = 1; i <= cards; i += 1) {
    issues.push((await post('/issues', { title: `Card ${String(i)}` }).expect(201)).body as Issue);
  }
  const [todo, doing, done] = (await board()).columns.map((column) => column.state.id);
  const move = (card: number, body: object) => post(`/issues/${String(card)}/move`, body);
  const numbers = async (column = 0) =>
    (await board()).columns[column]?.issues.map((issue) => issue.number);
  return { issues, todo, doing, done, move, numbers };
}

describe('board order', () => {
  it('matches a simple array model after many moves', async () => {
    const { issues, todo, move, numbers } = await setup(6);
    const model = [1, 2, 3, 4, 5, 6];
    const idOf = (n: number | undefined) => (n ? (issues[n - 1]?.id ?? null) : null);

    for (let step = 0; step < 40; step += 1) {
      const card = ((step * 5) % 6) + 1;
      model.splice(model.indexOf(card), 1);
      const index = (step * 7) % 6;
      const after = model[index - 1];
      model.splice(index, 0, card);
      await move(card, {
        stateId: todo,
        afterId: idOf(after),
        beforeId: idOf(model[index + 1]),
      }).expect(200);
    }
    await expect(numbers()).resolves.toEqual(model);
  });

  it('moves to another column, to the bottom when no anchor is given', async () => {
    const { doing, move, numbers } = await setup(3);
    await move(2, { stateId: doing }).expect(200);
    await move(1, { stateId: doing }).expect(200);
    await expect(numbers(0)).resolves.toEqual([3]);
    await expect(numbers(1)).resolves.toEqual([2, 1]);
  });

  it('rebalances a column when keys grow too long', async () => {
    const { issues, todo, move, numbers } = await setup(3);
    const long = (last: string) => `a0${'0'.repeat(40)}${last}`;
    for (const [i, last] of ['1', '2'].entries()) {
      await database.pool.query('update issues set board_rank = $1 where id = $2', [
        long(last),
        issues[i]?.id,
      ]);
    }
    await database.pool.query("update issues set board_rank = 'a5' where id = $1", [issues[2]?.id]);

    await move(3, { stateId: todo, afterId: issues[0]?.id }).expect(200);

    await expect(numbers()).resolves.toEqual([1, 3, 2]);
    const { rows } = await database.pool.query<{ n: number }>(
      'select max(length(board_rank)) as n from issues',
    );
    expect(rows[0]?.n).toBeLessThanOrEqual(MAX_RANK_LENGTH);
  });

  it('keeps ranks unique when cards are moved at the same time', async () => {
    const { doing, move } = await setup(8);
    await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((n) => move(n, { stateId: doing }).expect(200)));
    const { rows } = await database.pool.query<{ n: number }>(
      'select count(distinct board_rank)::int as n from issues',
    );
    expect(rows[0]?.n).toBe(8);
  });
});

describe('transitions and stale boards', () => {
  it('forbids done to in-progress and records closing', async () => {
    const { todo, doing, done, move } = await setup(1);
    const closed = (await move(1, { stateId: done }).expect(200)).body as Issue;
    expect(closed.closedAt).not.toBeNull();
    await move(1, { stateId: doing }).expect(422);
    const reopened = (await move(1, { stateId: todo }).expect(200)).body as Issue;
    expect(reopened.closedAt).toBeNull();
  });

  it('answers 409 when an anchor has left the column', async () => {
    const { issues, todo, doing, move } = await setup(3);
    await move(2, { stateId: doing }).expect(200);
    await move(1, { stateId: todo, afterId: issues[1]?.id }).expect(409);
  });
});

describe('placement rules', () => {
  it('finds the insertion point', () => {
    const ids = ['a', 'b', 'c'];
    expect(insertionIndex(ids, { afterId: null, beforeId: null })).toBe(3);
    expect(insertionIndex(ids, { afterId: 'a', beforeId: null })).toBe(1);
    expect(insertionIndex(ids, { afterId: null, beforeId: 'a' })).toBe(0);
    expect(() => insertionIndex(ids, { afterId: 'b', beforeId: 'a' })).toThrow(/changed/);
  });

  it('produces a key strictly between its neighbours', () => {
    const { rank, others } = planPlacement(['a0', 'a1'], 1);
    expect(others).toBeNull();
    expect(rank > 'a0' && rank < 'a1').toBe(true);
  });
});
