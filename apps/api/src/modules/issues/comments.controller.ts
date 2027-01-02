import { commentListQuerySchema, createCommentSchema, updateCommentSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { validate } from '../../common/middleware/validate';
import { getMembership } from '../projects';
import type { CommentsService } from './comments.service';
import { issueParamsSchema } from './issues.schemas';

export const commentParamsSchema = issueParamsSchema.extend({
  commentId: issueParamsSchema.shape.projectId,
});
export const listCommentsRequest = validate({ query: commentListQuerySchema });
export const createCommentRequest = validate({ body: createCommentSchema });
export const updateCommentRequest = validate({ body: updateCommentSchema });
export const commentRequest = validate({ params: commentParamsSchema });
export const commentIssueRequest = validate({ params: issueParamsSchema });

export function createCommentsController(service: CommentsService) {
  return {
    list: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { number } = commentIssueRequest.data(req).params;
      res.json(await service.list(projectId, number, listCommentsRequest.data(req).query));
    },
    create: async (req: Request, res: Response): Promise<void> => {
      const { number } = commentIssueRequest.data(req).params;
      const { body } = createCommentRequest.data(req).body;
      res.status(201).json(await service.create(getMembership(res), number, body));
    },
    update: async (req: Request, res: Response): Promise<void> => {
      const { number, commentId } = commentRequest.data(req).params;
      const { body } = updateCommentRequest.data(req).body;
      res.json(await service.update(getMembership(res), number, commentId, body));
    },
    remove: async (req: Request, res: Response): Promise<void> => {
      const { number, commentId } = commentRequest.data(req).params;
      await service.remove(getMembership(res), number, commentId);
      res.status(204).end();
    },
  };
}
