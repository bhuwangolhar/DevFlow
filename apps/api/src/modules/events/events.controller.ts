import { eventListQuerySchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { validate } from '../../common/middleware/validate';
import { getMembership } from '../projects';
import type { EventsService } from './events.service';

export const listEventsRequest = validate({ query: eventListQuerySchema });

export function createEventsController(service: EventsService) {
  return {
    list: async (req: Request, res: Response): Promise<void> => {
      const { query } = listEventsRequest.data(req);
      res.json(await service.list(getMembership(res).projectId, query));
    },
  };
}
