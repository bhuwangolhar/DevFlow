import { createHash } from 'node:crypto';
import {
  DiffError,
  hasRole,
  parseDiff,
  type CreatePull,
  type CreateRevision,
  type DiffFile,
  type Pull,
  type PullFile,
  type PullListQuery,
  type ProjectRole,
  type User,
  type UserSummary,
} from '@devflow/shared';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../common/errors/app-error';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import { createUnitOfWork, type DbExecutor } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { recordEvent } from '../events';
import { createProjectCatalog } from '../projects';
import { createUsersService } from '../users';
import { queuePrSummary } from './ai-summary.queue';
import { combineRules } from './mergeability';
import { createProtectionRepository } from './protection.repository';
import { createPullsRepository, type PullRow } from './pulls.repository';
import { createReviewsRepository } from './reviews.repository';

export interface Actor {
  projectId: string;
  userId: string;
  role: ProjectRole;
}

const notFound = () => new NotFoundError('Pull request not found');

function read(diff: string): DiffFile[] {
  try {
    return parseDiff(diff);
  } catch (error) {
    if (error instanceof DiffError) throw new UnprocessableError(error.message);
    throw error;
  }
}

/** Stands in for a commit SHA: the same diff gives the same value. */
const shaOf = (diff: string) =>
  createHash('sha1').update(diff.replaceAll('\r\n', '\n').trimEnd()).digest('hex');

const summary = ({ id, login, displayName, avatarUrl }: User): UserSummary => ({
  id,
  login,
  displayName,
  avatarUrl,
});

export async function mapPulls(executor: DbExecutor, rows: PullRow[]): Promise<Pull[]> {
  const people = await createUsersService(executor).findByIds([
    ...new Set(rows.flatMap((row) => [row.authorId, row.mergedBy ?? row.authorId])),
  ]);
  const stats = await createPullsRepository(executor).stats(rows.map((row) => row.id));

  return rows.map((row) => {
    const author = people.find((user) => user.id === row.authorId);
    if (!author) throw new Error(`Pull request ${row.id} has no author`);
    const merger = people.find((user) => user.id === row.mergedBy);
    const total = stats.find((item) => item.pullRequestId === row.id);
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      body: row.body,
      author: summary(author),
      mergedBy: merger ? summary(merger) : null,
      sourceBranch: row.sourceBranch,
      targetBranch: row.targetBranch,
      headSha: row.headSha,
      status: row.status,
      isDraft: row.isDraft,
      stats: {
        files: total?.files ?? 0,
        additions: total?.additions ?? 0,
        deletions: total?.deletions ?? 0,
      },
      mergedAt: row.mergedAt?.toISOString() ?? null,
      closedAt: row.closedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

/** Maps one row, using the caller's executor so it sees its own uncommitted writes. */
export const createPullMapper =
  (executor: DbExecutor) =>
  async (row: PullRow): Promise<Pull> => {
    const [dto] = await mapPulls(executor, [row]);
    if (!dto) throw new Error('Pull request mapping failed');
    return dto;
  };

export function createPullsService(db: Database) {
  const unitOfWork = createUnitOfWork(db);

  const toDto = (executor: DbExecutor, row: PullRow) => createPullMapper(executor)(row);

  async function find(projectId: string, number: number): Promise<PullRow> {
    const row = await createPullsRepository(db).findByNumber(projectId, number);
    if (!row) throw notFound();
    return row;
  }

  /** Locks an open pull request that the actor is allowed to change. */
  async function lockOwn(tx: DbExecutor, actor: Actor, number: number): Promise<PullRow> {
    const row = await createPullsRepository(tx).lockByNumber(actor.projectId, number);
    if (!row) throw notFound();
    if (row.authorId !== actor.userId && !hasRole(actor.role, 'maintainer')) {
      throw new ForbiddenError('Only the author or a maintainer can change this pull request');
    }
    if (row.status !== 'open') throw new ConflictError('The pull request is not open');
    return row;
  }

  const updatedEvent = (row: PullRow, actorId: string) => ({
    type: 'pr.updated' as const,
    projectId: row.projectId,
    actorId,
    entityId: row.id,
    payload: { number: row.number, title: row.title, headSha: row.headSha },
  });

  return {
    async create(actor: Actor, input: CreatePull): Promise<Pull> {
      // Parsed before the transaction, so no lock is held while working on a large diff.
      const files = read(input.diff);
      const { diff, headSha, targetBranch, ...fields } = input;

      return unitOfWork(async (tx) => {
        const catalog = createProjectCatalog(tx);
        const repository = createPullsRepository(tx);
        // Issues and pull requests share one sequence.
        const number = await catalog.nextNumber(actor.projectId);
        const target = targetBranch ?? (await catalog.defaultBranch(actor.projectId));
        if (target === fields.sourceBranch) {
          throw new UnprocessableError('The source and target branches must differ');
        }

        const row = await repository.insert({
          ...fields,
          projectId: actor.projectId,
          number,
          authorId: actor.userId,
          targetBranch: target,
          headSha: headSha ?? shaOf(diff),
        });
        await repository.replaceFiles(row.id, files);
        await queuePrSummary(tx, row.id, row.headSha);
        const dto = await toDto(tx, row);
        await recordEvent(tx, {
          type: 'pr.opened',
          projectId: actor.projectId,
          actorId: actor.userId,
          entityId: row.id,
          payload: { number, title: row.title },
        });
        return dto;
      });
    },

    /** A new push: the diff and head SHA are replaced. */
    async addRevision(actor: Actor, number: number, input: CreateRevision): Promise<Pull> {
      const files = read(input.diff);
      const headSha = input.headSha ?? shaOf(input.diff);

      return unitOfWork(async (tx) => {
        const current = await lockOwn(tx, actor, number);
        if (current.headSha === headSha) {
          throw new ConflictError('That head SHA is already the current one');
        }
        const repository = createPullsRepository(tx);
        const row = await repository.update(current.id, { headSha });
        await repository.replaceFiles(row.id, files);
        const rules = await createProtectionRepository(tx).list(actor.projectId);
        if (combineRules(rules, row.targetBranch).dismissStaleReviews) {
          await createReviewsRepository(tx).dismissStaleApprovals(row.id, headSha);
        }
        await queuePrSummary(tx, row.id, headSha);
        const dto = await toDto(tx, row);
        await recordEvent(tx, updatedEvent(row, actor.userId));
        return dto;
      });
    },

    async markReady(actor: Actor, number: number): Promise<Pull> {
      return unitOfWork(async (tx) => {
        const current = await lockOwn(tx, actor, number);
        if (!current.isDraft) throw new ConflictError('The pull request is not a draft');
        const row = await createPullsRepository(tx).update(current.id, { isDraft: false });
        const dto = await toDto(tx, row);
        await recordEvent(tx, updatedEvent(row, actor.userId));
        return dto;
      });
    },

    async get(projectId: string, number: number): Promise<Pull> {
      return toDto(db, await find(projectId, number));
    },

    async files(projectId: string, number: number): Promise<PullFile[]> {
      const { id } = await find(projectId, number);
      const rows = await createPullsRepository(db).listFiles(id);
      return rows.map(({ pullRequestId: _pullRequestId, ...file }) => file);
    },

    async list(projectId: string, { status, cursor, limit }: PullListQuery) {
      const rows = await createPullsRepository(db).list(
        projectId,
        status,
        limit,
        cursor ? decodeCursor(cursor) : undefined,
      );
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        items: await mapPulls(
          db,
          page.map((row) => row.pull),
        ),
        nextCursor:
          rows.length > limit && last
            ? encodeCursor({ createdAt: last.cursorCreatedAt, id: last.pull.id })
            : null,
      };
    },
  };
}

export type PullsService = ReturnType<typeof createPullsService>;
