import { createRevisionSchema, hasRole } from '@devflow/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Markdown } from '@/components/Markdown';
import { FormRow, Textarea } from '@/components/form-controls';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/session';
import { useMembers, useProject, useProjectId } from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { useAddRevision, useMarkReady } from '../hooks';
import { usePullContext } from './PullLayout';

function RevisionForm({ number, onDone }: { number: string; onDone: () => void }) {
  const add = useAddRevision(useProjectId(), number);
  const form = useForm({
    resolver: zodResolver(createRevisionSchema),
    defaultValues: { diff: '' },
  });

  return (
    <form
      className="space-y-2"
      noValidate
      onSubmit={(event) => {
        void form.handleSubmit((values) => add.mutate(values, { onSuccess: onDone }))(event);
      }}
    >
      <FormRow
        label="New unified diff"
        htmlFor="revision"
        error={form.formState.errors.diff?.message}
      >
        <Textarea
          id="revision"
          className="font-mono text-xs"
          spellCheck={false}
          {...form.register('diff')}
        />
      </FormRow>
      <div className="flex gap-2">
        <Button type="submit" disabled={add.isPending}>
          Push
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function ConversationTab() {
  const pull = usePullContext();
  const projectId = useProjectId();
  const { user } = useSession();
  const role = useProject(projectId).data?.role ?? 'viewer';
  const members = useMembers(projectId);
  const ready = useMarkReady(projectId, String(pull.number));
  const [pushing, setPushing] = useState(false);

  // The same rule as the API: this only decides which buttons to show.
  const canChange =
    pull.status === 'open' &&
    hasRole(role, 'contributor') &&
    (pull.author.id === user?.id || hasRole(role, 'maintainer'));

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-lg border p-4">
        <p className="text-xs text-muted-foreground">
          {pull.author.displayName} · {formatDateTime(pull.createdAt)}
        </p>
        {pull.body ? (
          <Markdown
            autolinks={{
              projectId,
              members: new Set(members.data?.items.map((m) => m.login.toLowerCase())),
            }}
          >
            {pull.body}
          </Markdown>
        ) : (
          <p className="text-muted-foreground">No description.</p>
        )}
      </div>
      {canChange &&
        (pushing ? (
          <RevisionForm number={String(pull.number)} onDone={() => setPushing(false)} />
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setPushing(true)}>
              Push new diff
            </Button>
            {pull.isDraft && (
              <Button disabled={ready.isPending} onClick={() => ready.mutate(undefined)}>
                Ready for review
              </Button>
            )}
          </div>
        ))}
    </div>
  );
}
