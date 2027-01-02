import type { Router, RequestHandler } from 'express';
import type { Database } from '../../db/client';
import { getUserId } from '../auth';
import { createProjectsController } from './projects.controller';
import { createRequireProjectRole } from './projects.middleware';
import { createProjectsRouter } from './projects.routes';
import { createProjectsService } from './projects.service';

export { createProjectCatalog } from './project-catalog';
export { DEFAULT_WORKFLOW_STATES } from './default-states';
export { getMembership, type Membership } from './projects.middleware';
export { registerProjectPaths } from './projects.openapi';
export { createProjectsRepository, type ProjectInput } from './projects.repository';

/** For other modules that own routes under /projects/:projectId. */
export function createProjectGuard(db: Database) {
  return createRequireProjectRole(createProjectsService(db), getUserId);
}

export interface ProjectsModuleDependencies {
  db: Database;
  requireAuth: RequestHandler;
}

export function createProjectsModule({ db, requireAuth }: ProjectsModuleDependencies): Router {
  const service = createProjectsService(db);
  return createProjectsRouter({
    controller: createProjectsController(service),
    requireAuth,
    db,
    requireRole: createRequireProjectRole(service, getUserId),
  });
}
export { createProjectsService } from './projects.service';
