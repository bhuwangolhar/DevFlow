import type { ProjectRole } from '@devflow/shared';
import type { RequestHandler, Response } from 'express';
import { NotFoundError } from '../../common/errors/app-error';
import { projectParamsSchema } from './projects.schemas';
import type { ProjectsService } from './projects.service';

export interface Membership {
  projectId: string;
  userId: string;
  role: ProjectRole;
}

/** Use after requireAuth, on any route with a :projectId parameter. */
export function createRequireProjectRole(
  service: Pick<ProjectsService, 'authorize'>,
  getUserId: (res: Response) => string,
) {
  return (minimum: ProjectRole): RequestHandler =>
    async (req, res, next) => {
      const params = projectParamsSchema.safeParse(req.params);
      // A malformed id cannot name a project, so it answers like a missing one.
      if (!params.success) throw new NotFoundError('Project not found');
      const { projectId } = params.data;
      const userId = getUserId(res);
      const role = await service.authorize(projectId, userId, minimum);
      res.locals.membership = { projectId, userId, role } satisfies Membership;
      next();
    };
}

export function getMembership(res: Response): Membership {
  const membership = res.locals.membership as Membership | undefined;
  if (!membership) throw new Error('requireProjectRole did not run for this route');
  return membership;
}
