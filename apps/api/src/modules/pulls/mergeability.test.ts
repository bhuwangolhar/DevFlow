import { matchesBranch, type Project, type Pull, type Mergeability } from '@devflow/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { createTestDatabase } from '../../test/database';
import { buildSilentLogger, buildTestEnv } from '../../test/helpers';
import { createTestUser } from '../../test/users';
import { FIXTURES } from './diff-fixtures';
import { combineRules, evaluateMergeability, type MergeFacts } from './mergeability';

const database = createTestDatabase();
beforeEach(() => database.reset());
afterAll(() => database.close());

const fresh = { reviewerId: 'a', isStale: false };
const stale = { reviewerId: 'a', isStale: true };
const codes = (facts: Partial<MergeFacts>) =>
  evaluateMergeability({
    isDraft: false,
    policy: {
      requiredApprovals: 1,
      requiredCheckNames: ['tests'],
      dismissStaleReviews: true,
      blockOnChangesRequested: true,
    },
    approvals: [fresh],
    changesRequested: [],
    dismissed: [],
    checks: [{ name: 'tests', conclusion: 'success' }],
    ...facts,
  }).reasons.map((reason) => reason.code);

describe('mergeability matrix', () => {
  const approvals = [
    ['approved', { approvals: [fresh] }, []],
    ['not approved', { approvals: [] }, ['NEEDS_APPROVALS']],
    ['a stale approval', { approvals: [stale] }, ['NEEDS_APPROVALS', 'STALE_REVIEW']],
    [
      'a dismissed approval',
      { approvals: [], dismissed: [stale] },
      ['NEEDS_APPROVALS', 'STALE_REVIEW'],
    ],
  ] as const;
  const changes = [
    ['', [], []],
    [' with changes requested', [fresh], ['CHANGES_REQUESTED']],
  ] as const;
  const checks = [
    ['passing', 'success', []],
    ['neutral', 'neutral', []],
    ['failed', 'failure', ['CHECK_FAILED']],
    ['cancelled', 'cancelled', ['CHECK_FAILED']],
    ['unfinished', null, ['CHECK_PENDING']],
  ] as const;

  for (const [approvalName, facts, approvalCodes] of approvals) {
    for (const [changeName, changesRequested, changeCodes] of changes) {
      for (const [checkName, conclusion, checkCodes] of checks) {
        it(`${approvalName}${changeName}, check ${checkName}`, () => {
          expect(
            codes({
              ...facts,
              changesRequested,
              checks: [{ name: 'tests', conclusion }],
            }),
          ).toEqual([...approvalCodes, ...changeCodes, ...checkCodes]);
        });
      }
    }
  }

  it('blocks drafts and missing checks, and ignores checks nobody requires', () => {
    expect(codes({ isDraft: true })).toEqual(['DRAFT']);
    expect(codes({ checks: [{ name: 'lint', conclusion: 'failure' }] })).toEqual(['CHECK_PENDING']);
  });
});

describe('rules', () => {
  it.each([
    ['main', 'main', true],
    ['main', 'maine', false],
    ['release/*', 'release/1.0', true],
    ['release/*', 'release', false],
    ['*', 'any/thing', true],
    ['a*a', 'a', false],
    ['a*b*c', 'axxbyyc', true],
    ['a*b*c', 'acb', false],
  ])('%s matches %s: %s', (pattern, branch, expected) => {
    expect(matchesBranch(pattern, branch)).toBe(expected);
  });

  it('combines every matching rule into the strictest', () => {
    const rule = {
      requiredApprovals: 1,
      requiredCheckNames: ['tests'],
      dismissStaleReviews: false,
      blockOnChangesRequested: false,
    };
    expect(
      combineRules(
        [
          { ...rule, branchPattern: '*' },
          {
            ...rule,
            branchPattern: 'main',
            requiredApprovals: 2,
            requiredCheckNames: ['lint'],
            dismissStaleReviews: true,
          },
          { ...rule, branchPattern: 'dev', requiredApprovals: 6 },
        ],
        'main',
      ),
    ).toEqual({
      requiredApprovals: 2,
      requiredCheckNames: ['tests', 'lint'],
      dismissStaleReviews: true,
      blockOnChangesRequested: false,
    });
  });
});

describe('branch protection API', () => {
  async function setup() {
    const app = createApp({ env: buildTestEnv(), logger: buildSilentLogger(), db: database.db });
    const owner = await createTestUser(database.db, 'owner');
    const reviewer = await createTestUser(database.db, 'reviewer');
    const project = (
      await request(app)
        .post('/api/v1/projects')
        .set('Authorization', owner.auth)
        .send({ name: 'API', slug: 'api' })
    ).body as Project;
    const base = `/api/v1/projects/${project.id}`;
    const send = (
      user: { auth: string },
      method: 'get' | 'post' | 'put',
      path: string,
      body?: object,
    ) => request(app)[method](`${base}${path}`).set('Authorization', user.auth).send(body);
    await send(owner, 'post', '/members', { login: 'reviewer', role: 'contributor' });
    const protect = (rule: object, user = owner) =>
      send(user, 'put', '/branch-protection', { rules: [{ branchPattern: 'main', ...rule }] });
    const open = async () =>
      (
        await send(owner, 'post', '/pulls', {
          title: 'x',
          sourceBranch: 'x',
          diff: FIXTURES.context,
        }).expect(201)
      ).body as Pull;
    const approve = (pull: Pull) =>
      send(reviewer, 'post', '/pulls/1/reviews', { state: 'approved', headSha: pull.headSha });
    const mergeability = async () =>
      (await send(owner, 'get', '/pulls/1/mergeability').expect(200)).body as Mergeability;
    const push = () => send(owner, 'post', '/pulls/1/revisions', { diff: FIXTURES.plain });
    return { owner, reviewer, send, protect, open, approve, mergeability, push };
  }

  it('is replaced as a whole, by maintainers only', async () => {
    const { owner, reviewer, send, protect } = await setup();
    await protect({ requiredApprovals: 1 }).expect(200);
    await protect({ requiredApprovals: 2 }, reviewer).expect(403);
    await send(owner, 'put', '/branch-protection', {
      rules: [{ branchPattern: 'a' }, { branchPattern: 'a' }],
    }).expect(400);
    await send(owner, 'put', '/branch-protection', { rules: [] }).expect(200);
    expect((await send(owner, 'get', '/branch-protection')).body).toEqual({ rules: [] });
  });

  it('dismisses approvals on a new push when the rule says so', async () => {
    const { protect, open, approve, mergeability, push } = await setup();
    await protect({ requiredApprovals: 1, dismissStaleReviews: true });
    const pull = await open();
    await approve(pull).expect(201);
    await expect(mergeability()).resolves.toEqual({ mergeable: true, reasons: [] });

    await push().expect(201);
    expect((await mergeability()).reasons.map((r) => r.code)).toEqual([
      'NEEDS_APPROVALS',
      'STALE_REVIEW',
    ]);
    const { rows } = await database.pool.query('select state from pr_reviews');
    expect(rows).toEqual([{ state: 'dismissed' }]);
  });

  it('keeps approvals on a new push otherwise', async () => {
    const { protect, open, approve, mergeability, push } = await setup();
    await protect({ requiredApprovals: 1 });
    await approve(await open());
    await push();
    await expect(mergeability()).resolves.toMatchObject({ mergeable: true });
  });
});
