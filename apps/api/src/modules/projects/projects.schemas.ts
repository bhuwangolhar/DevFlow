import {
  addMemberSchema,
  createProjectSchema,
  updateMemberSchema,
  updateProjectSchema,
} from '@devflow/shared';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';

export const projectParamsSchema = z.object({ projectId: z.uuid() });
export const memberParamsSchema = z.object({ projectId: z.uuid(), userId: z.uuid() });

export const createProjectRequest = validate({ body: createProjectSchema });
export const projectRequest = validate({ params: projectParamsSchema });
export const updateProjectRequest = validate({ body: updateProjectSchema });
export const addMemberRequest = validate({ body: addMemberSchema });
export const memberRequest = validate({ params: memberParamsSchema });
export const updateMemberRequest = validate({ body: updateMemberSchema });
