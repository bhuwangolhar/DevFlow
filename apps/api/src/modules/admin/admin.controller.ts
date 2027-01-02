import { jobListQuerySchema } from '@devflow/shared';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { NotFoundError } from '../../common/errors/app-error';
import { validate } from '../../common/middleware/validate';
import type { AdminService } from './admin.service';

export const jobParamsSchema = z.object({ id: z.uuid() });
export const listJobsRequest = validate({ query: jobListQuerySchema });
export const retryJobRequest = validate({ params: jobParamsSchema });

const userId = (res: Response) => res.locals.userId as string;

export function createAdminController(service: AdminService) {
  return {
    requireAdmin: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      // 404 rather than 403: others need not learn that these routes exist.
      if (!(await service.isAdmin(userId(res)))) throw new NotFoundError('Route not found');
      next();
    },
    status: async (_req: Request, res: Response): Promise<void> => {
      res.json({ isAdmin: await service.isAdmin(userId(res)) });
    },
    list: async (req: Request, res: Response): Promise<void> => {
      res.json(await service.list(listJobsRequest.data(req).query));
    },
    retry: async (req: Request, res: Response): Promise<void> => {
      res.status(202).json(await service.retry(retryJobRequest.data(req).params.id));
    },
  };
}
