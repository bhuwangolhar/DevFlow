import { duplicateCheckSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { validate } from '../../common/middleware/validate';
import { getMembership } from '../projects';
import type { DuplicatesService } from './duplicates.service';
import { issueRequest } from './issues.schemas';

export const duplicateCheckRequest = validate({ body: duplicateCheckSchema });

export function createDuplicatesController(service: DuplicatesService) {
  return {
    forIssue: async (req: Request, res: Response): Promise<void> => {
      const { number } = issueRequest.data(req).params;
      res.json(await service.forIssue(getMembership(res).projectId, number));
    },
    forDraft: async (req: Request, res: Response): Promise<void> => {
      const { body } = duplicateCheckRequest.data(req);
      res.json(await service.forDraft(getMembership(res).projectId, body));
    },
  };
}
