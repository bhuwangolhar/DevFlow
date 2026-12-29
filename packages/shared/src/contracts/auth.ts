import { z } from 'zod';

export const userSchema = z
  .object({
    id: z.uuid(),
    login: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
    email: z.string().nullable(),
    isDemo: z.boolean(),
  })
  .meta({ id: 'User' });

export const sessionSchema = z
  .object({ accessToken: z.string(), user: userSchema })
  .meta({ id: 'Session' });

export type User = z.infer<typeof userSchema>;
export type Session = z.infer<typeof sessionSchema>;
