import {
  labelListSchema,
  memberListSchema,
  projectListSchema,
  projectSchema,
  workflowStateListSchema,
  type CreateProject,
} from '@devflow/shared';
import { api } from '@/lib/api';

const base = '/v1/projects';

export const fetchProjects = (signal: AbortSignal) =>
  api.request(base, { schema: projectListSchema, signal });

export const fetchProject = (id: string, signal: AbortSignal) =>
  api.request(`${base}/${id}`, { schema: projectSchema, signal });

export const createProject = (body: CreateProject) =>
  api.request(base, { method: 'POST', body, schema: projectSchema });

export const fetchMembers = (id: string, signal: AbortSignal) =>
  api.request(`${base}/${id}/members`, { schema: memberListSchema, signal });

export const fetchLabels = (id: string, signal: AbortSignal) =>
  api.request(`${base}/${id}/labels`, { schema: labelListSchema, signal });

export const fetchStates = (id: string, signal: AbortSignal) =>
  api.request(`${base}/${id}/states`, { schema: workflowStateListSchema, signal });
