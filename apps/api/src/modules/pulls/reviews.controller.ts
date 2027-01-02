import { createPullCommentSchema, createReviewSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';
import { getMembership } from '../projects';
import { pullParamsSchema, pullRequest } from './pulls.controller';
import type { ReviewsService } from './reviews.service';

export const threadParamsSchema = pullParamsSchema.extend({ commentId: z.uuid() });
export const createReviewRequest = validate({ body: createReviewSchema });
export const createCommentRequest = validate({ body: createPullCommentSchema });
export const threadRequest = validate({ params: threadParamsSchema });

export function createReviewsController(service: ReviewsService) {
  const resolve = (resolved: boolean) => async (req: Request, res: Response) => {
    const { number, commentId } = threadRequest.data(req).params;
    const { projectId } = getMembership(res);
    res.json(await service.setResolved(projectId, number, commentId, resolved));
  };

  return {
    submit: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      const { body } = createReviewRequest.data(req);
      res.status(201).json(await service.submit(getMembership(res), number, body));
    },
    list: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      res.json(await service.list(getMembership(res).projectId, number));
    },
    comment: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      const { body } = createCommentRequest.data(req);
      res.status(201).json(await service.comment(getMembership(res), number, body));
    },
    listComments: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      const { projectId } = getMembership(res);
      res.json({ items: await service.listComments(projectId, number) });
    },
    resolve: resolve(true),
    unresolve: resolve(false),
  };
}
