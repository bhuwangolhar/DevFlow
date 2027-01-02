import { hasRole, type Comment, type CommentListQuery, type ProjectRole } from '@devflow/shared';
import { ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { recordEvent } from '../events';
import { createUsersService } from '../users';
import { createCommentsRepository, type CommentRow } from './comments.repository';
import { createIssuesRepository } from './issues.repository';

export interface Actor {
  projectId: string;
  userId: string;
  role: ProjectRole;
}

const missing = () => new NotFoundError('Comment not found');

export function createCommentsService(db: Database) {
  const repository = createCommentsRepository(db);
  const usersService = createUsersService(db);
  const unitOfWork = createUnitOfWork(db);

  async function findIssue(projectId: string, number: number) {
    const issue = await createIssuesRepository(db).findByNumber(projectId, number);
    if (!issue) throw new NotFoundError('Issue not found');
    return issue;
  }

  const issueId = async (projectId: string, number: number) =>
    (await findIssue(projectId, number)).id;

  async function toDtos(rows: CommentRow[]): Promise<Comment[]> {
    const people = await usersService.findByIds([...new Set(rows.map((row) => row.authorId))]);
    const authors = new Map(people.map((user) => [user.id, user]));
    return rows.map((row) => {
      const author = authors.get(row.authorId);
      if (!author) throw new Error(`Comment ${row.id} has no author`);
      const { id, login, displayName, avatarUrl } = author;
      return {
        id: row.id,
        body: row.body,
        author: { id, login, displayName, avatarUrl },
        createdAt: row.createdAt.toISOString(),
        editedAt: row.editedAt?.toISOString() ?? null,
      };
    });
  }

  async function toDto(row: CommentRow): Promise<Comment> {
    const [dto] = await toDtos([row]);
    if (!dto) throw new Error('Comment mapping failed');
    return dto;
  }

  return {
    async list(projectId: string, number: number, { cursor, limit }: CommentListQuery) {
      const rows = await repository.list(
        await issueId(projectId, number),
        limit,
        cursor ? decodeCursor(cursor) : undefined,
      );
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        items: await toDtos(page.map((row) => row.comment)),
        nextCursor:
          rows.length > limit && last
            ? encodeCursor({ createdAt: last.cursorCreatedAt, id: last.comment.id })
            : null,
      };
    },

    async create(actor: Actor, number: number, body: string): Promise<Comment> {
      const issue = await findIssue(actor.projectId, number);
      const row = await unitOfWork(async (tx) => {
        const comment = await createCommentsRepository(tx).insert({
          issueId: issue.id,
          authorId: actor.userId,
          body,
        });
        await recordEvent(tx, {
          type: 'issue.commented',
          projectId: actor.projectId,
          actorId: actor.userId,
          entityId: issue.id,
          payload: { number, title: issue.title, commentId: comment.id },
        });
        return comment;
      });
      return toDto(row);
    },

    /** Only the author may change the words: nobody can put text in someone else's mouth. */
    async update(actor: Actor, number: number, commentId: string, body: string): Promise<Comment> {
      const id = await issueId(actor.projectId, number);
      const comment = await repository.find(id, commentId);
      if (!comment) throw missing();
      if (comment.authorId !== actor.userId) {
        throw new ForbiddenError('Only the author can edit a comment');
      }
      const row = await repository.updateBody(id, commentId, body);
      if (!row) throw missing();
      return toDto(row);
    },

    /** Maintainers may delete anyone's comment, to moderate. */
    async remove(actor: Actor, number: number, commentId: string): Promise<void> {
      const id = await issueId(actor.projectId, number);
      const comment = await repository.find(id, commentId);
      if (!comment) throw missing();
      if (comment.authorId !== actor.userId && !hasRole(actor.role, 'maintainer')) {
        throw new ForbiddenError('Only the author or a maintainer can delete a comment');
      }
      await repository.remove(id, commentId);
    },
  };
}

export type CommentsService = ReturnType<typeof createCommentsService>;
