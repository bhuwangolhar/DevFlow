import type { Project, Pull, PullComment, ReviewList } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { aggregateReviews, type ReviewRecord } from './aggregate-reviews';
import { FIXTURES } from './diff-fixtures';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

async function setup() {
  const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
  const author = await createTestUser(database.db, 'author');
  const reviewer = await createTestUser(database.db, 'reviewer');
  const viewer = await createTestUser(database.db, 'viewer');
  const project = (
    await request(app)
      .post('/api/v1/projects')
      .set('Authorization', author.auth)
      .send({ name: 'API', slug: 'api' })
  ).body as Project;
  const base = `/api/v1/projects/${project.id}`;
  const send = (user: { auth: string }, method: 'get' | 'post', path: string, body?: object) =>
    request(app)[method](`${base}${path}`).set('Authorization', user.auth).send(body);
  await send(author, 'post', '/members', { login: 'reviewer', role: 'contributor' }).expect(201);
  await send(author, 'post', '/members', { login: 'viewer', role: 'viewer' }).expect(201);
  const pull = (
    await send(author, 'post', '/pulls', {
      title: 'Change',
      sourceBranch: 'feat/x',
      diff: FIXTURES.context,
    }).expect(201)
  ).body as Pull;

  const review = (user: { auth: string }, state: string, headSha = pull.headSha) =>
    send(user, 'post', '/pulls/1/reviews', { state, body: 'notes', headSha });
  const onLine = (line: number, side: string, extra: object = {}) =>
    send(reviewer, 'post', '/pulls/1/comments', {
      filePath: 'c.ts',
      line,
      side,
      headSha: pull.headSha,
      body: 'why?',
      ...extra,
    });
  const summary = async () =>
    ((await send(author, 'get', '/pulls/1/reviews').expect(200)).body as ReviewList).summary;
  const comments = async () =>
    ((await send(viewer, 'get', '/pulls/1/comments').expect(200)).body as { items: PullComment[] })
      .items;
  const push = () => send(author, 'post', '/pulls/1/revisions', { diff: FIXTURES.plain });
  return { author, reviewer, viewer, send, review, onLine, summary, comments, push };
}

describe('reviews', () => {
  it('keeps the latest verdict and marks it stale after a push', async () => {
    const { reviewer, review, summary, push } = await setup();
    await review(reviewer, 'changes_requested').expect(201);
    await review(reviewer, 'approved').expect(201);
    await review(reviewer, 'commented').expect(201);

    await expect(summary()).resolves.toMatchObject({
      approvals: [{ user: { login: 'reviewer' }, isStale: false }],
      changesRequested: [],
    });
    await push().expect(201);
    await expect(summary()).resolves.toMatchObject({ approvals: [{ isStale: true }] });
  });

  it('refuses self-approval, viewers and an old head', async () => {
    const { author, reviewer, viewer, review, push } = await setup();
    await review(author, 'approved').expect(422);
    await review(author, 'commented').expect(201);
    await review(viewer, 'approved').expect(403);
    await push();
    await review(reviewer, 'approved').expect(409);
  });
});

describe('line comments', () => {
  it('accepts only lines that exist on that side', async () => {
    const { onLine } = await setup();
    // Old lines 10-12, new lines 10-13.
    await onLine(11, 'left').expect(201);
    await onLine(13, 'right').expect(201);
    await onLine(13, 'left').expect(422);
    await onLine(99, 'right').expect(422);
    await onLine(11, 'right', { filePath: 'other.ts' }).expect(422);
  });

  it('threads replies, resolves and reopens', async () => {
    const { author, viewer, send, onLine, comments } = await setup();
    const root = (await onLine(11, 'right')).body as PullComment;
    const reply = (
      await send(author, 'post', '/pulls/1/comments', { parentId: root.id, body: 'because' })
    ).body as PullComment;
    const nested = (
      await send(author, 'post', '/pulls/1/comments', { parentId: reply.id, body: 'also' })
    ).body as PullComment;
    expect([reply.parentId, nested.parentId]).toEqual([root.id, root.id]);

    const url = `/pulls/1/comments/${root.id}`;
    await send(viewer, 'post', `${url}/resolve`).expect(403);
    await send(author, 'post', `${url}/resolve`).expect(200);
    expect((await comments())[0]?.resolvedAt).not.toBeNull();
    await send(author, 'post', `${url}/unresolve`).expect(200);
    await send(author, 'post', `/pulls/1/comments/${reply.id}/resolve`).expect(404);
  });

  it('marks threads outdated after a push', async () => {
    const { onLine, comments, push } = await setup();
    await onLine(11, 'right').expect(201);
    await push();
    expect((await comments())[0]?.isOutdated).toBe(true);
    await onLine(11, 'right').expect(409);
  });

  it('records events', async () => {
    const { author, reviewer, send, review, onLine } = await setup();
    await onLine(11, 'right');
    await review(reviewer, 'approved');
    const events = (await send(author, 'get', '/events')).body as { items: { type: string }[] };
    expect(events.items.slice(0, 2).map((event) => event.type)).toEqual([
      'pr.review_submitted',
      'pr.commented',
    ]);
  });
});

describe('aggregateReviews', () => {
  const record = (reviewerId: string, state: ReviewRecord['state'], headSha = 'h') => ({
    reviewerId,
    state,
    headSha,
  });

  it('ignores dismissed verdicts and people who may no longer review', () => {
    const result = aggregateReviews(
      [record('a', 'approved'), record('a', 'dismissed'), record('gone', 'approved')],
      'h',
      new Set(['a']),
    );
    expect(result).toEqual({
      approvals: [],
      changesRequested: [],
      dismissed: [{ reviewerId: 'a', isStale: false }],
    });
  });
});
