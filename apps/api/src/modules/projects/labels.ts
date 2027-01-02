import { createLabelSchema, updateLabelSchema, type ProjectRole } from '@devflow/shared';
import type { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { isUniqueViolation } from '../../common/errors/db-errors';
import { validate } from '../../common/middleware/validate';
import type { Database } from '../../db/client';
import { getMembership } from './projects.middleware';
import { createProjectsRepository } from './projects.repository';

export const labelParamsSchema = z.object({ projectId: z.uuid(), labelId: z.uuid() });
const createRequest = validate({ body: createLabelSchema });
const updateRequest = validate({ body: updateLabelSchema });
const paramsRequest = validate({ params: labelParamsSchema });

const taken = () => new ConflictError('A label with that name already exists');
const missing = () => new NotFoundError('Label not found');

export function addLabelRoutes(
  router: Router,
  deps: {
    db: Database;
    requireRole: (minimum: ProjectRole) => RequestHandler;
    writeLimit: RequestHandler;
  },
): void {
  const { db, requireRole, writeLimit } = deps;
  const repository = createProjectsRepository(db);
  const write = [writeLimit, requireRole('maintainer')];

  router.get('/:projectId/labels', requireRole('viewer'), async (_req, res) => {
    res.json({ items: await repository.listLabels(getMembership(res).projectId) });
  });

  router.post('/:projectId/labels', ...write, createRequest, async (req, res) => {
    const { projectId } = getMembership(res);
    const label = await repository.insertLabel({ projectId, ...createRequest.data(req).body });
    if (!label) throw taken();
    res.status(201).json(label);
  });

  router.patch(
    '/:projectId/labels/:labelId',
    ...write,
    paramsRequest,
    updateRequest,
    async (req, res) => {
      const { projectId, labelId } = paramsRequest.data(req).params;
      const label = await repository
        .updateLabel(projectId, labelId, updateRequest.data(req).body)
        .catch((error: unknown) => {
          throw isUniqueViolation(error) ? taken() : error;
        });
      if (!label) throw missing();
      res.json(label);
    },
  );

  router.delete('/:projectId/labels/:labelId', ...write, paramsRequest, async (req, res) => {
    const { projectId, labelId } = paramsRequest.data(req).params;
    if (!(await repository.deleteLabel(projectId, labelId))) throw missing();
    res.status(204).end();
  });
}
