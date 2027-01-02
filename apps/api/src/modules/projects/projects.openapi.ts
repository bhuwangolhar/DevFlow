import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  addMemberSchema,
  createLabelSchema,
  labelListSchema,
  labelSchema,
  updateLabelSchema,
  createProjectSchema,
  createStateSchema,
  errorResponseSchema,
  memberListSchema,
  memberSchema,
  projectListSchema,
  projectSchema,
  updateMemberSchema,
  updateProjectSchema,
  updateStateSchema,
  workflowStateSchema,
  workflowStateListSchema,
} from '@devflow/shared';
import type { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';
import { labelParamsSchema } from './labels.controller';
import { stateParamsSchema } from './states.controller';
import { memberParamsSchema, projectParamsSchema } from './projects.schemas';

interface Operation {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  summary: string;
  status: 200 | 201 | 204;
  response?: z.ZodType;
  body?: z.ZodType;
  params?: z.ZodObject;
}

const base = '/api/v1/projects';
const one = `${base}/{projectId}`;
const project = projectParamsSchema;
const member = memberParamsSchema;

const operations: Operation[] = [
  {
    method: 'get',
    path: base,
    summary: 'My projects',
    status: 200,
    response: projectListSchema,
  },
  {
    method: 'post',
    path: base,
    summary: 'Create a project',
    status: 201,
    body: createProjectSchema,
    response: projectSchema,
  },
  {
    method: 'get',
    path: one,
    summary: 'Get a project (viewer)',
    status: 200,
    params: project,
    response: projectSchema,
  },
  {
    method: 'patch',
    path: one,
    summary: 'Update a project (maintainer)',
    status: 200,
    params: project,
    body: updateProjectSchema,
    response: projectSchema,
  },
  {
    method: 'get',
    path: `${one}/members`,
    summary: 'List members (viewer)',
    status: 200,
    params: project,
    response: memberListSchema,
  },
  {
    method: 'post',
    path: `${one}/members`,
    summary: 'Add a member (owner)',
    status: 201,
    params: project,
    body: addMemberSchema,
    response: memberSchema,
  },
  {
    method: 'patch',
    path: `${one}/members/{userId}`,
    summary: 'Change a role (owner)',
    status: 200,
    params: member,
    body: updateMemberSchema,
    response: memberSchema,
  },
  {
    method: 'delete',
    path: `${one}/members/{userId}`,
    summary: 'Remove a member (owner)',
    status: 204,
    params: member,
  },
  {
    method: 'get',
    path: `${one}/states`,
    summary: 'List workflow states (viewer)',
    status: 200,
    params: project,
    response: workflowStateListSchema,
  },
  {
    method: 'post',
    path: `${one}/states`,
    summary: 'Create a state (maintainer)',
    status: 201,
    params: project,
    body: createStateSchema,
    response: workflowStateSchema,
  },
  {
    method: 'patch',
    path: `${one}/states/{stateId}`,
    summary: 'Rename or reorder a state (maintainer)',
    status: 200,
    params: stateParamsSchema,
    body: updateStateSchema,
    response: workflowStateSchema,
  },
  {
    method: 'delete',
    path: `${one}/states/{stateId}`,
    summary: 'Delete an empty state (maintainer)',
    status: 204,
    params: stateParamsSchema,
  },
  {
    method: 'get',
    path: `${one}/labels`,
    summary: 'List labels (viewer)',
    status: 200,
    params: project,
    response: labelListSchema,
  },
  {
    method: 'post',
    path: `${one}/labels`,
    summary: 'Create a label (maintainer)',
    status: 201,
    params: project,
    body: createLabelSchema,
    response: labelSchema,
  },
  {
    method: 'patch',
    path: `${one}/labels/{labelId}`,
    summary: 'Update a label (maintainer)',
    status: 200,
    params: labelParamsSchema,
    body: updateLabelSchema,
    response: labelSchema,
  },
  {
    method: 'delete',
    path: `${one}/labels/{labelId}`,
    summary: 'Delete a label (maintainer)',
    status: 204,
    params: labelParamsSchema,
  },
];

export function registerProjectPaths(registry: OpenAPIRegistry): void {
  for (const { method, path, summary, status, response, body, params } of operations) {
    registry.registerPath({
      method,
      path,
      summary,
      tags: ['Projects'],
      security: [{ bearerAuth: [] }],
      request: {
        ...(params && { params }),
        ...(body && { body: jsonContent(body) }),
      },
      responses: {
        [status]: { description: 'Success', ...(response && jsonContent(response)) },
        default: { description: 'Error', ...jsonContent(errorResponseSchema) },
      },
    });
  }
}
