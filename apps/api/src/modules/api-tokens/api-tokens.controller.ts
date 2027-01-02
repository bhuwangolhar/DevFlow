import { createTokenSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';
import { getUserId } from '../auth';
import type { ApiTokensService } from './api-tokens.service';

export const createTokenRequest = validate({ body: createTokenSchema });
export const revokeTokenRequest = validate({ params: z.object({ id: z.uuid() }) });

export function createApiTokensController(service: ApiTokensService) {
  return {
    list: async (_req: Request, res: Response): Promise<void> => {
      res.json({ items: await service.list(getUserId(res)) });
    },
    create: async (req: Request, res: Response): Promise<void> => {
      const { body } = createTokenRequest.data(req);
      res.status(201).json(await service.create(getUserId(res), body));
    },
    revoke: async (req: Request, res: Response): Promise<void> => {
      await service.revoke(getUserId(res), revokeTokenRequest.data(req).params.id);
      res.status(204).end();
    },
  };
}
