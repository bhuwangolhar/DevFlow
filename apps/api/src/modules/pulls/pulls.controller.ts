import { createPullSchema, createRevisionSchema, pullListQuerySchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';
import { getMembership } from '../projects';
import type { PullsService } from './pulls.service';

export const pullParamsSchema = z.object({
  projectId: z.uuid(),
  number: z.coerce.number().int().positive().max(2_147_483_647),
});

export const createPullRequest = validate({ body: createPullSchema });
export const createRevisionRequest = validate({ body: createRevisionSchema });
export const listPullsRequest = validate({ query: pullListQuerySchema });
export const pullRequest = validate({ params: pullParamsSchema });

export function createPullsController(service: PullsService) {
  return {
    create: async (req: Request, res: Response): Promise<void> => {
      const { body } = createPullRequest.data(req);
      res.status(201).json(await service.create(getMembership(res), body));
    },
    list: async (req: Request, res: Response): Promise<void> => {
      const { query } = listPullsRequest.data(req);
      res.json(await service.list(getMembership(res).projectId, query));
    },
    get: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      res.json(await service.get(getMembership(res).projectId, number));
    },
    files: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      res.json({ items: await service.files(getMembership(res).projectId, number) });
    },
    addRevision: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      const { body } = createRevisionRequest.data(req);
      res.status(201).json(await service.addRevision(getMembership(res), number, body));
    },
    markReady: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      res.json(await service.markReady(getMembership(res), number));
    },
  };
}
