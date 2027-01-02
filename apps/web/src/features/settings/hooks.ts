import { labelSchema, memberSchema, workflowStateSchema } from '@devflow/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';

const RESPONSES = {
  states: workflowStateSchema,
  labels: labelSchema,
  members: memberSchema,
};

export interface SettingsChange {
  method: 'POST' | 'PATCH' | 'DELETE';
  /** Omitted when creating. */
  id?: string;
  body?: unknown;
}

/** One mutation shape for the three settings collections of a project. */
export function useSettingsMutation(projectId: string, collection: keyof typeof RESPONSES) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ method, id, body }: SettingsChange) => {
      const path = `/v1/projects/${projectId}/${collection}${id ? `/${id}` : ''}`;
      const schema: z.ZodType<unknown> =
        method === 'DELETE' ? z.undefined() : RESPONSES[collection];
      return api.request(path, { method, body, schema });
    },
    onSuccess: () => {
      toast.add({ title: 'Saved', type: 'success' });
    },
    onError: (error) => toast.add({ title: error.message, type: 'error' }),
    // Columns, labels and names appear on issues and the board too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', projectId] }),
  });
}
