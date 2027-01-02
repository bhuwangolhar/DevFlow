import {
  createdWebhookSchema,
  createWebhookSchema,
  deliveryListSchema,
  deliverySchema,
  WEBHOOK_EVENT_TYPES,
  webhookListSchema,
  webhookSchema,
  type CreateWebhook,
  type Webhook,
  type WebhookDelivery,
} from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ConfirmDelete } from '@/components/ConfirmDelete';
import { FormRow } from '@/components/form-controls';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

const onError = (error: Error) => toast.add({ title: error.message, type: 'error' });

function outcome({ status, attempts, responseStatus, durationMs }: WebhookDelivery): string {
  return [
    STATUS_TEXT[status],
    attempts > 1 && `${String(attempts)} attempts`,
    responseStatus !== null && `HTTP ${String(responseStatus)}`,
    durationMs !== null && `${String(durationMs)} ms`,
  ]
    .filter(Boolean)
    .join(', ');
}

const STATUS_TEXT = {
  pending: 'waiting',
  succeeded: 'succeeded',
  failed: 'failed',
  dead: 'gave up',
};

/** Fast while something is about to happen; slow while a retry is hours away. */
function pollInterval(deliveries: WebhookDelivery[]): number | false {
  const waiting = deliveries.filter((delivery) => delivery.status === 'pending');
  if (waiting.length === 0) return false;
  const soon = waiting.some(
    ({ nextAttemptAt }) =>
      nextAttemptAt === null || Date.parse(nextAttemptAt) - Date.now() < 15_000,
  );
  return soon ? 2_000 : 30_000;
}

export function DeliveryLog({ path }: { path: string }) {
  const queryClient = useQueryClient();
  const redeliver = useMutation({
    mutationFn: (id: string) =>
      api.request(`${path}/deliveries/${id}/redeliver`, {
        method: 'POST',
        schema: deliverySchema,
      }),
    onSuccess: () => toast.add({ title: 'Queued to send again', type: 'success' }),
    onError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['webhook-deliveries', path] }),
  });
  const log = useInfiniteQuery({
    queryKey: ['webhook-deliveries', path],
    queryFn: ({ pageParam, signal }) =>
      api.request(`${path}/deliveries${pageParam ? `?cursor=${String(pageParam)}` : ''}`, {
        schema: deliveryListSchema,
        signal,
      }),
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    // Deliveries are sent in the background, so keep looking while any is waiting.
    refetchInterval: (query) =>
      pollInterval(query.state.data?.pages.flatMap((page) => page.items) ?? []),
  });

  if (log.isPending) return <Loading />;
  if (!log.data) {
    return <ErrorState message={log.error.message} onRetry={() => void log.refetch()} />;
  }
  const deliveries = log.data.pages.flatMap((page) => page.items);

  return (
    <div className="space-y-2">
      <Button
        size="sm"
        variant="outline"
        disabled={log.isFetching}
        onClick={() => void log.refetch()}
      >
        Refresh
      </Button>
      {deliveries.length === 0 ? (
        <EmptyState>Nothing sent yet. Do one of the chosen things in this project.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border text-sm">
          {deliveries.map((delivery) => (
            <li key={delivery.id} className="space-y-1 p-2">
              <p>
                <code>{delivery.eventType}</code>{' '}
                <span
                  className={
                    ['failed', 'dead'].includes(delivery.status) ? 'text-destructive' : undefined
                  }
                >
                  {outcome(delivery)}
                </span>
              </p>
              <p className="text-xs text-muted-foreground">{formatDateTime(delivery.createdAt)}</p>
              {delivery.responseSnippet && (
                <details>
                  <summary className="cursor-pointer text-xs">Response</summary>
                  <pre className="max-h-40 overflow-auto text-xs break-all whitespace-pre-wrap">
                    {delivery.responseSnippet}
                  </pre>
                </details>
              )}
              {delivery.status !== 'pending' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={redeliver.isPending}
                  aria-label={`Redeliver ${delivery.eventType}`}
                  onClick={() => redeliver.mutate(delivery.id)}
                >
                  Redeliver
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {log.hasNextPage && (
        <Button
          size="sm"
          variant="outline"
          disabled={log.isFetchingNextPage}
          onClick={() => void log.fetchNextPage()}
        >
          Load older
        </Button>
      )}
    </div>
  );
}

function WebhookItem({
  webhook,
  path,
  onChanged,
}: {
  webhook: Webhook;
  path: string;
  onChanged: () => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const toggle = useMutation({
    mutationFn: () =>
      api.request(path, {
        method: 'PATCH',
        body: { isActive: !webhook.isActive },
        schema: webhookSchema,
      }),
    onSuccess: () =>
      toast.add({
        title: webhook.isActive ? 'Webhook disabled' : 'Webhook enabled',
        type: 'success',
      }),
    onError,
    onSettled: onChanged,
  });
  const remove = useMutation({
    mutationFn: () => api.request(path, { method: 'DELETE', schema: z.undefined() }),
    onSuccess: () => toast.add({ title: 'Webhook deleted', type: 'success' }),
    onError,
    onSettled: onChanged,
  });

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium break-all">{webhook.url}</p>
          <p className="text-xs text-muted-foreground">
            {webhook.isActive ? 'Active' : 'Disabled'}. {webhook.eventTypes.join(', ')}
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((open) => !open)}
        >
          Deliveries
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={toggle.isPending}
          onClick={() => toggle.mutate()}
        >
          {webhook.isActive ? 'Disable' : 'Enable'}
        </Button>
        <ConfirmDelete action="Delete" name={webhook.url} onConfirm={() => remove.mutate()} />
      </div>
      {isOpen && <DeliveryLog path={path} />}
    </li>
  );
}

export function WebhooksSection({ projectId }: { projectId: string }) {
  const path = `/v1/projects/${projectId}/webhooks`;
  const queryClient = useQueryClient();
  const queryKey = ['projects', projectId, 'webhooks'];
  // Held only while this page is open: the server cannot show it again.
  const [secret, setSecret] = useState<string | null>(null);
  const webhooks = useQuery({
    queryKey,
    queryFn: ({ signal }) => api.request(path, { schema: webhookListSchema, signal }),
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey });
  const form = useForm<
    z.input<typeof createWebhookSchema>,
    unknown,
    z.output<typeof createWebhookSchema>
  >({
    resolver: zodResolver(createWebhookSchema),
    defaultValues: { url: '', eventTypes: ['pr.opened', 'pr.merged'] },
  });
  const create = useMutation({
    // Returns nothing, so TanStack Query never holds the secret.
    mutationFn: async (body: CreateWebhook) => {
      const created = await api.request(path, {
        method: 'POST',
        body,
        schema: createdWebhookSchema,
      });
      setSecret(created.secret);
    },
    onSuccess: () => {
      form.reset();
      toast.add({ title: 'Webhook added', type: 'success' });
    },
    onError,
    onSettled: invalidate,
  });
  const { errors } = form.formState;

  return (
    <section aria-labelledby="webhooks-title" className="space-y-3">
      <h2 id="webhooks-title" className="text-lg font-semibold">
        Webhooks
      </h2>
      {secret && (
        <div role="status" className="space-y-2 rounded-lg border p-4">
          <p className="text-sm font-medium">
            Copy the signing secret now. It will not be shown again.
          </p>
          <code className="block text-sm break-all">{secret}</code>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                void navigator.clipboard
                  .writeText(secret)
                  .then(() => toast.add({ title: 'Copied', type: 'success' }))
                  .catch(() => toast.add({ title: 'Copy it by hand', type: 'error' }));
              }}
            >
              Copy
            </Button>
            <Button size="sm" variant="outline" onClick={() => setSecret(null)}>
              Done
            </Button>
          </div>
        </div>
      )}
      {webhooks.isPending ? (
        <Loading />
      ) : !webhooks.data ? (
        <ErrorState message={webhooks.error.message} onRetry={() => void webhooks.refetch()} />
      ) : webhooks.data.items.length === 0 ? (
        <EmptyState>No webhooks. Add one to tell another service what happens here.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {webhooks.data.items.map((webhook) => (
            <WebhookItem
              key={webhook.id}
              webhook={webhook}
              path={`${path}/${webhook.id}`}
              onChanged={invalidate}
            />
          ))}
        </ul>
      )}
      <form
        className="space-y-3 rounded-lg border p-4"
        noValidate
        onSubmit={(event) => {
          void form.handleSubmit((body) => create.mutate(body))(event);
        }}
      >
        <h3 className="font-semibold">New webhook</h3>
        <FormRow label="URL to send to" htmlFor="webhook-url" error={errors.url?.message}>
          <Input id="webhook-url" type="url" {...form.register('url')} />
        </FormRow>
        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">Send when</legend>
          {WEBHOOK_EVENT_TYPES.map((type) => (
            <label key={type} className="flex items-center gap-2">
              <input type="checkbox" value={type} {...form.register('eventTypes')} />
              <code>{type}</code>
            </label>
          ))}
          {errors.eventTypes && (
            <p role="alert" className="text-destructive">
              {errors.eventTypes.message}
            </p>
          )}
        </fieldset>
        <Button type="submit" disabled={create.isPending}>
          Add webhook
        </Button>
      </form>
    </section>
  );
}
