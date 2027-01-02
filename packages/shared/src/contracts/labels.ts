import { z } from 'zod';

const name = z.string().trim().min(1).max(50);
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'a hex colour such as #1d76db')
  .transform((value) => value.toLowerCase());

export const labelSchema = z
  .object({ id: z.uuid(), name: z.string(), color: z.string() })
  .meta({ id: 'Label' });
export const labelListSchema = z.object({ items: z.array(labelSchema) }).meta({ id: 'LabelList' });
export const createLabelSchema = z.object({ name, color }).meta({ id: 'CreateLabel' });
export const updateLabelSchema = z
  .object({ name, color })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'provide at least one field')
  .meta({ id: 'UpdateLabel' });

export type Label = z.infer<typeof labelSchema>;
export type CreateLabel = z.infer<typeof createLabelSchema>;
export type UpdateLabel = z.infer<typeof updateLabelSchema>;
