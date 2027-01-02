import { branchProtectionSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { validate } from '../../common/middleware/validate';
import { getMembership } from '../projects';
import type { ProtectionService } from './protection.service';
import { pullRequest } from './pulls.controller';

export const replaceRulesRequest = validate({ body: branchProtectionSchema });

export function createProtectionController(service: ProtectionService) {
  return {
    list: async (_req: Request, res: Response): Promise<void> => {
      res.json({ rules: await service.list(getMembership(res).projectId) });
    },
    replace: async (req: Request, res: Response): Promise<void> => {
      const { rules } = replaceRulesRequest.data(req).body;
      res.json({ rules: await service.replace(getMembership(res).projectId, rules) });
    },
    mergeability: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      res.json(await service.mergeability(getMembership(res).projectId, number));
    },
  };
}
