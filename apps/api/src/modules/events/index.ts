import { Router, type RequestHandler } from 'express';
import type { Database } from '../../db/client';
import { createProjectGuard } from '../projects';
import { createEventsController, listEventsRequest } from './events.controller';
import { createEventsService } from './events.service';

export { EVENTS_CHANNEL } from './events.repository';
export { createEventsService } from './events.service';
export { registerEventPaths } from './events.openapi';
export { recordEvent, type EventInput } from './record-event';

/** Mounted at /api/v1/projects/:projectId/events. */
export function createEventsModule({
  db,
  requireAuth,
}: {
  db: Database;
  requireAuth: RequestHandler;
}): Router {
  const controller = createEventsController(createEventsService(db));
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    requireAuth,
    createProjectGuard(db)('viewer'),
    listEventsRequest,
    controller.list,
  );
  return router;
}
