import { closingReferences, hasRole, type Pull } from '@devflow/shared';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/session';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { useClosePull, useMergePull } from '../hooks';

export function MergeBox({ pull }: { pull: Pull }) {
  const projectId = useProjectId();
  const { user } = useSession();
  const role = useProject(projectId).data?.role ?? 'viewer';
  const merge = useMergePull(projectId, String(pull.number));
  const close = useClosePull(projectId, String(pull.number));

  if (pull.status === 'merged') {
    return (
      <p className="rounded-lg border p-4 text-sm">
        Merged by {pull.mergedBy?.displayName} on {pull.mergedAt && formatDateTime(pull.mergedAt)}.
      </p>
    );
  }
  if (pull.status === 'closed') {
    return <p className="rounded-lg border p-4 text-sm">Closed without merging.</p>;
  }

  const canMerge = hasRole(role, 'maintainer');
  const canClose = canMerge || (hasRole(role, 'contributor') && pull.author.id === user?.id);
  const closes = closingReferences(`${pull.title}\n${pull.body}`);
  const busy = merge.isPending || close.isPending;
  if (!canClose) return null;

  return (
    <section aria-label="Merge" className="space-y-2 rounded-lg border p-4">
      {closes.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Merging closes {closes.map((n) => `#${String(n)}`).join(', ')} if they are open issues.
        </p>
      )}
      {pull.isDraft && <p className="text-sm">Drafts cannot be merged.</p>}
      <div className="flex gap-2">
        {canMerge && (
          <Button disabled={busy || pull.isDraft} onClick={() => merge.mutate(pull.headSha)}>
            Merge pull request
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={() => close.mutate(undefined)}>
          Close pull request
        </Button>
      </div>
    </section>
  );
}
