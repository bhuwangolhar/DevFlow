import { z } from 'zod';
import { userSummarySchema } from './issues';

const body = z.string().trim().min(1, 'Write something first').max(50_000);

export const createCommentSchema = z.object({ body }).meta({ id: 'CreateComment' });
export const updateCommentSchema = z.object({ body }).meta({ id: 'UpdateComment' });

export const commentListQuerySchema = z.object({
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const commentSchema = z
  .object({
    id: z.uuid(),
    body: z.string(),
    author: userSummarySchema,
    createdAt: z.iso.datetime(),
    editedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Comment' });

export const commentListSchema = z
  .object({ items: z.array(commentSchema), nextCursor: z.string().nullable() })
  .meta({ id: 'CommentList' });

export type Comment = z.infer<typeof commentSchema>;
export type CreateComment = z.infer<typeof createCommentSchema>;
export type CommentListQuery = z.infer<typeof commentListQuerySchema>;
