import { createStateSchema, updateStateSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';
import { getMembership } from './projects.middleware';
import type { StatesService } from './states.service';

export const stateParamsSchema = z.object({ projectId: z.uuid(), stateId: z.uuid() });
export const createStateRequest = validate({ body: createStateSchema });
export const updateStateRequest = validate({ body: updateStateSchema });
export const stateRequest = validate({ params: stateParamsSchema });

export function createStatesController(service: StatesService) {
  return {
    list: async (_req: Request, res: Response): Promise<void> => {
      res.json({ items: await service.list(getMembership(res).projectId) });
    },
    create: async (req: Request, res: Response): Promise<void> => {
      const { body } = createStateRequest.data(req);
      res.status(201).json(await service.create(getMembership(res).projectId, body));
    },
    update: async (req: Request, res: Response): Promise<void> => {
      const { projectId, stateId } = stateRequest.data(req).params;
      res.json(await service.update(projectId, stateId, updateStateRequest.data(req).body));
    },
    remove: async (req: Request, res: Response): Promise<void> => {
      const { projectId, stateId } = stateRequest.data(req).params;
      await service.remove(projectId, stateId);
      res.status(204).end();
    },
  };
}
