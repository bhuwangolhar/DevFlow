import {
  canTransition,
  type Board,
  type MoveIssue,
  type CreateIssue,
  type Issue,
  type IssueListQuery,
  type UpdateIssue,
  type User,
  type UserSummary,
} from '@devflow/shared';
import { generateKeyBetween } from 'fractional-indexing';
import { NotFoundError, UnprocessableError } from '../../common/errors/app-error';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import { createUnitOfWork, type DbExecutor } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { recordEvent } from '../events';
import { createProjectCatalog } from '../projects';
import { createUsersService } from '../users';
import { insertionIndex, planPlacement } from './board';
import { queueEmbedding } from './embeddings.queue';
import { createIssuesRepository, type IssuePatch, type IssueRow } from './issues.repository';

const BOARD_COLUMN_LIMIT = 200;

const notFound = () => new NotFoundError('Issue not found');

const summary = ({ id, login, displayName, avatarUrl }: User): UserSummary => ({
  id,
  login,
  displayName,
  avatarUrl,
});

export function createIssuesService(db: Database) {
  const unitOfWork = createUnitOfWork(db);

  /** Loads everything for a page of issues in a fixed number of queries (no N+1). */
  async function toDtos(executor: DbExecutor, projectId: string, rows: IssueRow[]) {
    const catalog = createProjectCatalog(executor);
    const links = await createIssuesRepository(executor).listLabelLinks(rows.map((row) => row.id));
    const states = new Map((await catalog.listStates(projectId)).map((state) => [state.id, state]));
    const labels = await catalog.listLabels(projectId);
    const userIds = rows.flatMap((row) => [row.reporterId, row.assigneeId ?? []].flat());
    const people = await createUsersService(executor).findByIds([...new Set(userIds)]);
    const users = new Map(people.map((user) => [user.id, summary(user)]));

    return rows.map((row): Issue => {
      const state = states.get(row.stateId);
      const reporter = users.get(row.reporterId);
      if (!state || !reporter) throw new Error(`Issue ${row.id} has a dangling reference`);
      const ids = new Set(
        links.filter((link) => link.issueId === row.id).map((link) => link.labelId),
      );
      return {
        id: row.id,
        number: row.number,
        title: row.title,
        body: row.body,
        priority: row.priority,
        state: { id: state.id, name: state.name, category: state.category },
        labels: labels.filter((label) => ids.has(label.id)),
        assignee: (row.assigneeId && users.get(row.assigneeId)) || null,
        reporter,
        boardRank: row.boardRank,
        closedAt: row.closedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  async function toDto(executor: DbExecutor, row: IssueRow): Promise<Issue> {
    const [dto] = await toDtos(executor, row.projectId, [row]);
    if (!dto) throw new Error('Issue mapping failed');
    return dto;
  }

  async function checkReferences(
    executor: DbExecutor,
    projectId: string,
    {
      assigneeId,
      labelIds,
    }: { assigneeId?: string | null | undefined; labelIds?: string[] | undefined },
  ): Promise<void> {
    const catalog = createProjectCatalog(executor);
    if (assigneeId && !(await catalog.isMember(projectId, assigneeId))) {
      throw new UnprocessableError('The assignee is not a member of this project');
    }
    if (labelIds?.length) {
      const known = new Set((await catalog.listLabels(projectId)).map((label) => label.id));
      if (!labelIds.every((labelId) => known.has(labelId))) {
        throw new UnprocessableError('Unknown label for this project');
      }
    }
  }

  /**
   * Puts an issue into a column, for both PATCH and move. The caller must hold the project's
   * sequence lock, so no other card can take the same key meanwhile.
   */
  async function place(
    executor: DbExecutor,
    current: IssueRow,
    stateId: string,
    anchors: { afterId: string | null; beforeId: string | null },
  ): Promise<{ patch: IssuePatch; from: string; to: string }> {
    const states = await createProjectCatalog(executor).listStates(current.projectId);
    const from = states.find((state) => state.id === current.stateId);
    const to = states.find((state) => state.id === stateId);
    if (!from || !to) throw new UnprocessableError('Unknown state for this project');
    if (!canTransition(from.category, to.category)) {
      throw new UnprocessableError('Reopen the issue into a to-do state first');
    }

    const repository = createIssuesRepository(executor);
    const column = (await repository.column(current.projectId, stateId)).filter(
      (card) => card.id !== current.id,
    );
    const index = insertionIndex(
      column.map((card) => card.id),
      anchors,
    );
    const { rank, others } = planPlacement(
      column.map((card) => card.rank),
      index,
    );
    if (others) {
      for (const [i, card] of column.entries()) {
        const fresh = others[i];
        if (fresh !== undefined) await repository.setRank(card.id, fresh);
      }
    }

    const wasDone = from.category === 'done';
    const isDone = to.category === 'done';
    const patch: IssuePatch = {
      stateId,
      boardRank: rank,
      closed: isDone === wasDone ? undefined : isDone ? 'now' : 'open',
    };
    return { patch, from: from.name, to: to.name };
  }

  /** The names of the fields whose value really changes. State changes are reported as moves. */
  async function changedFields(
    executor: DbExecutor,
    current: IssueRow,
    { title, body, priority, assigneeId, labelIds }: UpdateIssue,
  ): Promise<string[]> {
    const next = { title, body, priority, assigneeId };
    const fields: string[] = (['title', 'body', 'priority', 'assigneeId'] as const).filter(
      (name) => next[name] !== undefined && next[name] !== current[name],
    );
    if (labelIds) {
      const links = await createIssuesRepository(executor).listLabelLinks([current.id]);
      const before = links.map((link) => link.labelId).sort();
      if (before.join() !== [...labelIds].sort().join()) fields.push('labelIds');
    }
    return fields;
  }

  const eventBase = (row: IssueRow, actorId: string) => ({
    projectId: row.projectId,
    actorId,
    entityId: row.id,
  });
  const issueRef = ({ number, title }: IssueRow) => ({ number, title });

  return {
    async board(projectId: string): Promise<Board> {
      const states = await createProjectCatalog(db).listStates(projectId);
      const repository = createIssuesRepository(db);
      const columns = await Promise.all(
        states.map((state) => repository.listColumn(projectId, state.id, BOARD_COLUMN_LIMIT + 1)),
      );
      // One batch for all columns, so the query count does not grow with the card count.
      const dtos = await toDtos(
        db,
        projectId,
        columns.flatMap((rows) => rows.slice(0, BOARD_COLUMN_LIMIT)),
      );
      const byId = new Map(dtos.map(({ body: _body, ...card }) => [card.id, card]));
      return {
        columns: states.map(({ id, name, category, position }, i) => ({
          state: { id, name, category, position },
          issues: (columns[i] ?? []).flatMap((row) => byId.get(row.id) ?? []),
          hasMore: (columns[i]?.length ?? 0) > BOARD_COLUMN_LIMIT,
        })),
      };
    },

    move(projectId: string, actorId: string, number: number, input: MoveIssue): Promise<Issue> {
      return unitOfWork(async (tx) => {
        const repository = createIssuesRepository(tx);
        await createProjectCatalog(tx).lockSequence(projectId);
        const current = await repository.lockByNumber(projectId, number);
        if (!current) throw notFound();
        const { stateId, ...anchors } = input;
        const { patch, from, to } = await place(tx, current, stateId, anchors);
        const row = await repository.update(current.id, patch);
        const dto = await toDto(tx, row);
        await recordEvent(tx, {
          type: 'issue.moved',
          ...eventBase(row, actorId),
          payload: { ...issueRef(row), from, to },
        });
        return dto;
      });
    },

    create(projectId: string, reporterId: string, input: CreateIssue): Promise<Issue> {
      return unitOfWork(async (tx) => {
        const catalog = createProjectCatalog(tx);
        const repository = createIssuesRepository(tx);
        // First: this locks the project's counter row until commit, so creates in one
        // project run one at a time and the rank read below cannot go stale.
        const number = await catalog.nextNumber(projectId);
        await checkReferences(tx, projectId, input);

        const states = await catalog.listStates(projectId);
        const state = states.find((item) => item.category === 'todo') ?? states[0];
        if (!state) throw new UnprocessableError('The project has no workflow states');

        const { labelIds, ...fields } = input;
        const row = await repository.insert({
          ...fields,
          projectId,
          number,
          reporterId,
          stateId: state.id,
          boardRank: generateKeyBetween(await repository.lastRank(projectId, state.id), null),
        });
        await repository.setLabels(row.id, labelIds);
        await queueEmbedding(tx, row.id);
        const dto = await toDto(tx, row);
        // Last, so the event lock is held as briefly as possible.
        await recordEvent(tx, {
          type: 'issue.created',
          ...eventBase(row, reporterId),
          payload: issueRef(row),
        });
        return dto;
      });
    },

    async get(projectId: string, number: number): Promise<Issue> {
      const row = await createIssuesRepository(db).findByNumber(projectId, number);
      if (!row) throw notFound();
      return toDto(db, row);
    },

    async list(projectId: string, query: IssueListQuery) {
      const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
      const rows = await createIssuesRepository(db).list({ ...query, projectId, cursor });
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: await toDtos(
          db,
          projectId,
          page.map((row) => row.issue),
        ),
        nextCursor:
          rows.length > query.limit && last
            ? encodeCursor({ createdAt: last.cursorCreatedAt, id: last.issue.id })
            : null,
      };
    },

    update(projectId: string, actorId: string, number: number, input: UpdateIssue): Promise<Issue> {
      return unitOfWork(async (tx) => {
        const catalog = createProjectCatalog(tx);
        const repository = createIssuesRepository(tx);
        // Same lock order as create: counter, then issue.
        if (input.stateId) await catalog.lockSequence(projectId);
        const current = await repository.lockByNumber(projectId, number);
        if (!current) throw notFound();
        await checkReferences(tx, projectId, input);

        const { labelIds, stateId, ...fields } = input;
        const changed = await changedFields(tx, current, input);
        const move =
          stateId && stateId !== current.stateId
            ? // A changed state puts the issue at the bottom of the target column.
              await place(tx, current, stateId, { afterId: null, beforeId: null })
            : undefined;
        const row = await repository.update(current.id, { ...fields, ...move?.patch });
        if (labelIds) await repository.setLabels(row.id, labelIds);
        if (changed.includes('title') || changed.includes('body')) {
          await queueEmbedding(tx, row.id);
        }
        const dto = await toDto(tx, row);

        if (changed.length > 0) {
          await recordEvent(tx, {
            type: 'issue.updated',
            ...eventBase(row, actorId),
            payload: { ...issueRef(row), fields: changed },
          });
        }
        if (move) {
          await recordEvent(tx, {
            type: 'issue.moved',
            ...eventBase(row, actorId),
            payload: { ...issueRef(row), from: move.from, to: move.to },
          });
        }
        return dto;
      });
    },
  };
}

export type IssuesService = ReturnType<typeof createIssuesService>;
