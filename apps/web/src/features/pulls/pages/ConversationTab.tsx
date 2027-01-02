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
import { AiSummaryCard } from '../components/AiSummaryCard';
import { ChecksPanel } from '../components/ChecksPanel';
import { MergeBox } from '../components/MergeBox';
import { ReviewPanel } from '../components/ReviewPanel';
import { ThreadView } from '../components/ThreadView';
import { useAddRevision, useMarkReady, usePullComments } from '../hooks';
import { toThreads } from '../threads';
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
  const comments = usePullComments(projectId, String(pull.number));
  const threads = toThreads(comments.data?.items ?? []);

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
      <AiSummaryCard pull={pull} />
      <ReviewPanel pull={pull} />
      <ChecksPanel pull={pull} />
      <MergeBox pull={pull} />
      {threads.length > 0 && (
        <section aria-labelledby="threads-title" className="space-y-2">
          <h2 id="threads-title" className="text-lg font-semibold">
            Line comments
          </h2>
          {threads.map((thread) => (
            <ThreadView
              key={thread.root.id}
              projectId={projectId}
              number={String(pull.number)}
              thread={thread}
              canWrite={pull.status === 'open' && hasRole(role, 'contributor')}
              showLocation
            />
          ))}
        </section>
      )}
    </div>
  );
}
