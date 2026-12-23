import { systemMetadataSchema, type MetadataKey } from '@workhub/shared';
import { api } from '@/lib/api';

export function fetchMetadata(key: MetadataKey, signal: AbortSignal) {
  return api.request(`/v1/system/metadata/${key}`, { schema: systemMetadataSchema, signal });
}
