import {
  createIssueSchema,
  issueListQuerySchema,
  moveIssueSchema,
  updateIssueSchema,
} from '@devflow/shared';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';

export const issueParamsSchema = z.object({
  projectId: z.uuid(),
  number: z.coerce.number().int().positive().max(2_147_483_647),
});

export const createIssueRequest = validate({ body: createIssueSchema });
export const listIssuesRequest = validate({ query: issueListQuerySchema });
export const issueRequest = validate({ params: issueParamsSchema });
export const updateIssueRequest = validate({ body: updateIssueSchema });
export const moveIssueRequest = validate({ body: moveIssueSchema });
