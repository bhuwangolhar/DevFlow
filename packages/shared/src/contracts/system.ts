import { z } from 'zod';

export const PUBLIC_METADATA_KEYS = ['seed.version'] as const;
export type MetadataKey = (typeof PUBLIC_METADATA_KEYS)[number];

export const metadataParamsSchema = z.object({ key: z.enum(PUBLIC_METADATA_KEYS) });

export const metadataQuerySchema = z.object({
  includeUpdatedAt: z.enum(['true', 'false']).optional(),
});

export const systemMetadataSchema = z
  .object({
    key: z.enum(PUBLIC_METADATA_KEYS),
    value: z.string(),
    updatedAt: z.iso.datetime().optional(),
  })
  .meta({ id: 'SystemMetadata' });

export type SystemMetadata = z.infer<typeof systemMetadataSchema>;
