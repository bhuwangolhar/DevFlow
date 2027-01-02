import { canTransition, hasRole, ISSUE_PRIORITIES, type IssuePriority } from '@devflow/shared';
import { useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { Markdown } from '@/components/Markdown';
import { FormRow, Select } from '@/components/form-controls';
import { ErrorState, Loading, usePageTitle } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  useLabels,
  useMembers,
  useProject,
  useProjectId,
  useStates,
} from '@/features/projects/hooks';
import { usePull } from '@/features/pulls/hooks';
import { ApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { Comments } from '../components/Comments';
import { EditIssueForm } from '../components/EditIssueForm';
import { LabelChip } from '../components/LabelChip';
import { PossibleDuplicates } from '../components/PossibleDuplicates';
import { useDuplicates, useIssue, useUpdateIssue } from '../hooks';

export function IssueDetailPage() {
  const { number = '' } = useParams();
  // Following #123 keeps this route mounted: the key resets the edit forms per issue.
  return <IssueDetail key={number} number={number} />;
}

function IssueDetail({ number }: { number: string }) {
  const projectId = useProjectId();
  const { data: issue, error, isPending, refetch } = useIssue(projectId, number);
  const project = useProject(projectId);
  const states = useStates(projectId);
  const labels = useLabels(projectId);
  const members = useMembers(projectId);
  const duplicates = useDuplicates(projectId, number);
  const update = useUpdateIssue(projectId, Number(number));
  const [editing, setEditing] = useState(false);
  usePageTitle(issue ? `${issue.title} #${String(issue.number)}` : 'Issue');
  // Issues and pull requests share numbers, so #12 may be either.
  const missing = error instanceof ApiError && error.status === 404;
  const pull = usePull(projectId, number, missing);

  if (pull.data) return <Navigate to={`/app/projects/${projectId}/pulls/${number}`} replace />;
  if (isPending || (missing && pull.isFetching)) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  const canWrite = !!project.data && hasRole(project.data.role, 'contributor');
  const locked = !canWrite || update.isPending;
  // Show the choice at once; if the save fails, the control falls back to the server value.
  const pending = update.isPending ? update.variables : undefined;
  const autolinks = {
    projectId,
    members: new Set(members.data?.items.map((member) => member.login.toLowerCase())),
  };
  const selected = new Set(pending?.labelIds ?? issue.labels.map((label) => label.id));

  return (
    <article className="grid gap-6 md:grid-cols-[1fr_14rem]">
      <div className="min-w-0 space-y-3">
        <h1 className="text-2xl font-semibold break-words">
          {issue.title} <span className="text-muted-foreground">#{issue.number}</span>
        </h1>
        <p className="text-sm text-muted-foreground">
          Opened {formatDateTime(issue.createdAt)} by {issue.reporter.displayName}
        </p>
        {editing ? (
          <EditIssueForm
            issue={issue}
            busy={update.isPending}
            onCancel={() => setEditing(false)}
            onSave={(values) => update.mutate(values, { onSuccess: () => setEditing(false) })}
          />
        ) : (
          <>
            <div className="rounded-lg border p-4">
              {issue.body ? (
                <Markdown autolinks={autolinks}>{issue.body}</Markdown>
              ) : (
                <p className="text-muted-foreground">No description.</p>
              )}
            </div>
            {canWrite && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
          </>
        )}
        <PossibleDuplicates projectId={projectId} items={duplicates.data?.items ?? []} />
        <Comments
          projectId={projectId}
          number={number}
          role={project.data?.role ?? 'viewer'}
          autolinks={autolinks}
        />
      </div>

      <aside className="space-y-3">
        <FormRow label="State" htmlFor="state">
          <Select
            id="state"
            disabled={locked}
            value={pending?.stateId ?? issue.state.id}
            onChange={(event) => update.mutate({ stateId: event.target.value })}
          >
            {(
              states.data?.items.filter((state) =>
                canTransition(issue.state.category, state.category),
              ) ?? [issue.state]
            ).map((state) => (
              <option key={state.id} value={state.id}>
                {state.name}
              </option>
            ))}
          </Select>
        </FormRow>
        <FormRow label="Priority" htmlFor="priority">
          <Select
            id="priority"
            disabled={locked}
            value={pending?.priority ?? issue.priority}
            onChange={(event) => update.mutate({ priority: event.target.value as IssuePriority })}
          >
            {ISSUE_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </Select>
        </FormRow>
        <FormRow label="Assignee" htmlFor="assignee">
          <Select
            id="assignee"
            disabled={locked || !members.data}
            value={
              pending?.assigneeId !== undefined
                ? (pending.assigneeId ?? '')
                : (issue.assignee?.id ?? '')
            }
            onChange={(event) => update.mutate({ assigneeId: event.target.value || null })}
          >
            <option value="">Unassigned</option>
            {members.data?.items.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.displayName}
              </option>
            ))}
          </Select>
        </FormRow>
        <fieldset disabled={locked} className="space-y-1">
          <legend className="text-sm font-medium">Labels</legend>
          {canWrite ? (
            labels.data?.items.map((label) => (
              <label key={label.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.has(label.id)}
                  onChange={(event) => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(label.id);
                    else next.delete(label.id);
                    update.mutate({ labelIds: [...next] });
                  }}
                />
                <LabelChip label={label} />
              </label>
            ))
          ) : (
            <div className="flex flex-wrap gap-1">
              {issue.labels.map((label) => (
                <LabelChip key={label.id} label={label} />
              ))}
            </div>
          )}
        </fieldset>
      </aside>
    </article>
  );
}
