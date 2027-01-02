import type { Request, Response } from 'express';
import { getUserId } from '../auth';
import { getMembership } from './projects.middleware';
import {
  addMemberRequest,
  createProjectRequest,
  memberRequest,
  updateMemberRequest,
  updateProjectRequest,
} from './projects.schemas';
import type { ProjectsService } from './projects.service';

export function createProjectsController(service: ProjectsService) {
  return {
    create: async (req: Request, res: Response): Promise<void> => {
      const { body } = createProjectRequest.data(req);
      res.status(201).json(await service.create(getUserId(res), body));
    },

    list: async (_req: Request, res: Response): Promise<void> => {
      res.status(200).json({ items: await service.list(getUserId(res)) });
    },

    get: async (_req: Request, res: Response): Promise<void> => {
      const { projectId, userId } = getMembership(res);
      res.status(200).json(await service.get(projectId, userId));
    },

    update: async (req: Request, res: Response): Promise<void> => {
      const { projectId, role } = getMembership(res);
      const { body } = updateProjectRequest.data(req);
      res.status(200).json(await service.update(projectId, role, body));
    },

    listMembers: async (_req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      res.status(200).json({ items: await service.listMembers(projectId) });
    },

    listStates: async (_req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      res.status(200).json({ items: await service.listStates(projectId) });
    },

    addMember: async (req: Request, res: Response): Promise<void> => {
      const { projectId, userId } = getMembership(res);
      const { body } = addMemberRequest.data(req);
      res.status(201).json(await service.addMember(projectId, userId, body));
    },

    updateMember: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { params } = memberRequest.data(req);
      const { body } = updateMemberRequest.data(req);
      res.status(200).json(await service.updateMember(projectId, params.userId, body.role));
    },

    removeMember: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { params } = memberRequest.data(req);
      await service.removeMember(projectId, params.userId);
      res.status(204).end();
    },
  };
}

export type ProjectsController = ReturnType<typeof createProjectsController>;
