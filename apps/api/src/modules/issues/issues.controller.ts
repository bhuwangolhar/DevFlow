import type { Request, Response } from 'express';
import { getUserId } from '../auth';
import { getMembership } from '../projects';
import {
  createIssueRequest,
  issueRequest,
  listIssuesRequest,
  moveIssueRequest,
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

    board: async (_req: Request, res: Response): Promise<void> => {
      res.status(200).json(await service.board(getMembership(res).projectId));
    },

    move: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { params } = issueRequest.data(req);
      const { body } = moveIssueRequest.data(req);
      res.status(200).json(await service.move(projectId, getUserId(res), params.number, body));
    },

    update: async (req: Request, res: Response): Promise<void> => {
      const { projectId } = getMembership(res);
      const { params } = issueRequest.data(req);
      const { body } = updateIssueRequest.data(req);
      res.status(200).json(await service.update(projectId, getUserId(res), params.number, body));
    },
  };
}
