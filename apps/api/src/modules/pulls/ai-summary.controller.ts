import type { Request, Response } from 'express';
import { getMembership } from '../projects';
import type { AiSummaryService } from './ai-summary.service';
import { pullRequest } from './pulls.controller';

export function createAiSummaryController(service: AiSummaryService) {
  return {
    get: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      res.json(await service.get(getMembership(res).projectId, number));
    },
    regenerate: async (req: Request, res: Response): Promise<void> => {
      const { number } = pullRequest.data(req).params;
      // Accepted, not done: the worker writes it.
      res.status(202).json(await service.regenerate(getMembership(res).projectId, number));
    },
  };
}
