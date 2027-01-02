import { reportCheckSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { validate } from '../../common/middleware/validate';
import { getTokenId } from '../api-tokens';
import { getMembership } from '../projects';
import type { ChecksService } from './checks.service';
import { pullRequest } from './pulls.controller';

export const reportCheckRequest = validate({ body: reportCheckSchema });

export function createChecksController(service: ChecksService) {
  return {
    report: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      const { body } = reportCheckRequest.data(req);
      const result = await service.report(getMembership(res), getTokenId(res), number, body);
      res.status(result.created ? 201 : 200).json(result.check);
    },
    list: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      res.json({ items: await service.list(getMembership(res).projectId, number) });
    },
  };
}
