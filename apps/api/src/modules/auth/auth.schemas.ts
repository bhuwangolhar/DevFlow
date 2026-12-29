import { z } from 'zod';
import { validate } from '../../common/middleware/validate';

export const callbackQuerySchema = z.object({
  code: z.string().min(1).max(200).optional(),
  state: z.string().min(1).max(200).optional(),
  error: z.string().max(200).optional(),
});

export const callbackRequest = validate({ query: callbackQuerySchema });
