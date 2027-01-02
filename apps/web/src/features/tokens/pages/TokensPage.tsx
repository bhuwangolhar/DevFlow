import {
  apiTokenListSchema,
  createdTokenSchema,
  createTokenSchema,
  TOKEN_SCOPES,
  type CreateToken,
} from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ConfirmDelete } from '@/components/ConfirmDelete';
import { FormRow } from '@/components/form-controls';
import { EmptyState, ErrorState, Loading, usePageTitle } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

const PATH = '/v1/me/tokens';
const KEY = ['tokens'];
const onError = (error: Error) => toast.add({ title: error.message, type: 'error' });

export function TokensPage() {
  usePageTitle('API tokens');
  const queryClient = useQueryClient();
  // Held only while this page is open: the server cannot show it again.
  const [secret, setSecret] = useState<string | null>(null);
  const tokens = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api.request(PATH, { schema: apiTokenListSchema, signal }),
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: KEY });
  const create = useMutation({
    // Not api.request's cache: the token must not be stored by TanStack Query.
    mutationFn: async (body: CreateToken) => {
      const created = await api.request(PATH, {
        method: 'POST',
        body,
        schema: createdTokenSchema,
      });
      setSecret(created.token);
    },
    onSuccess: invalidate,
    onError,
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      api.request(`${PATH}/${id}`, { method: 'DELETE', schema: z.undefined() }),
    onSuccess: invalidate,
    onError,
  });
  const form = useForm<
    z.input<typeof createTokenSchema>,
    unknown,
    z.output<typeof createTokenSchema>
  >({
    resolver: zodResolver(createTokenSchema),
    defaultValues: { name: '', scopes: ['checks:write'], expiresInDays: 90 },
  });
  const { errors } = form.formState;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">API tokens</h1>
      {secret && (
        <div role="status" className="space-y-2 rounded-lg border p-4">
          <p className="text-sm font-medium">Copy your token now. It will not be shown again.</p>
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
      {tokens.isPending ? (
        <Loading />
      ) : !tokens.data ? (
        <ErrorState message={tokens.error.message} onRetry={() => void tokens.refetch()} />
      ) : tokens.data.items.length === 0 ? (
        <EmptyState>No active tokens.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {tokens.data.items.map((token) => (
            <li key={token.id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {token.name} <code className="text-xs">{token.prefix}…</code>
                </p>
                <p className="text-xs text-muted-foreground">
                  {token.scopes.join(', ')} · expires {formatDateTime(token.expiresAt)} ·{' '}
                  {token.lastUsedAt
                    ? `last used ${formatDateTime(token.lastUsedAt)}`
                    : 'never used'}
                </p>
              </div>
              <ConfirmDelete
                action="Revoke"
                name={token.name}
                onConfirm={() => revoke.mutate(token.id)}
              />
            </li>
          ))}
        </ul>
      )}
      <form
        className="space-y-3 rounded-lg border p-4"
        noValidate
        onSubmit={(event) => {
          void form.handleSubmit((body) => create.mutate(body, { onSuccess: () => form.reset() }))(
            event,
          );
        }}
      >
        <h2 className="font-semibold">New token</h2>
        <FormRow label="Name" htmlFor="token-name" error={errors.name?.message}>
          <Input id="token-name" {...form.register('name')} />
        </FormRow>
        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">Scopes</legend>
          {TOKEN_SCOPES.map((scope) => (
            <label key={scope} className="flex items-center gap-2">
              <input type="checkbox" value={scope} {...form.register('scopes')} />
              <code>{scope}</code>
            </label>
          ))}
          {errors.scopes && (
            <p role="alert" className="text-destructive">
              {errors.scopes.message}
            </p>
          )}
        </fieldset>
        <FormRow
          label="Expires in (days)"
          htmlFor="token-days"
          error={errors.expiresInDays?.message}
        >
          <Input
            id="token-days"
            type="number"
            min={1}
            max={365}
            {...form.register('expiresInDays')}
          />
        </FormRow>
        <Button type="submit" disabled={create.isPending}>
          Create token
        </Button>
      </form>
    </section>
  );
}
