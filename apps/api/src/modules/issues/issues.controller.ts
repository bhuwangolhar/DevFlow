import type { Request, Response } from 'express';
import { getUserId } from '../auth';
import { getMembership } from '../projects';
import {
  createIssueRequest,
  issueRequest,
  listIssuesRequest,
  updateIssueRequest,
} from './issues.schemas';
import type { IssuesService } from './issues.service';

export function createIssuesController(service: IssuesService) {
  return {
    create: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { body } = createIssueRequest.data(req);
      res.status(201).json(await service.create(projectId, getUserId(res), body));
    },

    list: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      res.status(200).json(await service.list(projectId, listIssuesRequest.data(req).query));
    },

    get: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { params } = issueRequest.data(req);
      res.status(200).json(await service.get(projectId, params.number));
    },

    update: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { params } = issueRequest.data(req);
      const { body } = updateIssueRequest.data(req);
      res.status(200).json(await service.update(projectId, params.number, body));
    },
  };
}
