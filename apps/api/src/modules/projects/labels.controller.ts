import { createLabelSchema, updateLabelSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';
import type { LabelsService } from './labels.service';
import { getMembership } from './projects.middleware';

export const labelParamsSchema = z.object({ projectId: z.uuid(), labelId: z.uuid() });
export const createLabelRequest = validate({ body: createLabelSchema });
export const updateLabelRequest = validate({ body: updateLabelSchema });
export const labelRequest = validate({ params: labelParamsSchema });

export function createLabelsController(service: LabelsService) {
  return {
    list: async (_req: Request, res: Response): Promise<void> => {
      res.json({ items: await service.list(getMembership(res).projectId) });
    },
    create: async (req: Request, res: Response): Promise<void> => {
      const { body } = createLabelRequest.data(req);
      res.status(201).json(await service.create(getMembership(res).projectId, body));
    },
    update: async (req: Request, res: Response): Promise<void> => {
      const { projectId, labelId } = labelRequest.data(req).params;
      res.json(await service.update(projectId, labelId, updateLabelRequest.data(req).body));
    },
    remove: async (req: Request, res: Response): Promise<void> => {
      const { projectId, labelId } = labelRequest.data(req).params;
      await service.remove(projectId, labelId);
      res.status(204).end();
    },
  };
}
