import { closingReferences, hasRole, type Pull } from '@devflow/shared';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/session';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { useClosePull, useMergeability, useMergePull } from '../hooks';

export function MergeBox({ pull }: { pull: Pull }) {
  const projectId = useProjectId();
  const { user } = useSession();
  const role = useProject(projectId).data?.role ?? 'viewer';
  const merge = useMergePull(projectId, String(pull.number));
  const close = useClosePull(projectId, String(pull.number));
  const check = useMergeability(projectId, String(pull.number), pull.status === 'open');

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
  const reasons = check.data?.reasons ?? [];

  return (
    <section aria-label="Merge" className="space-y-2 rounded-lg border p-4">
      {closes.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Merging closes {closes.map((n) => `#${String(n)}`).join(', ')} if they are open issues.
        </p>
      )}
      {check.isPending ? (
        <p role="status" className="text-sm">
          Checking whether this can be merged...
        </p>
      ) : reasons.length > 0 ? (
        <ul aria-label="Blocking reasons" className="list-disc pl-5 text-sm text-destructive">
          {reasons.map((reason) => (
            <li key={`${reason.code}:${reason.message}`}>{reason.message}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">{check.data ? 'Ready to merge.' : 'Could not check the rules.'}</p>
      )}
      <div className="flex gap-2">
        {canMerge && (
          <Button
            disabled={busy || !check.data?.mergeable}
            onClick={() => merge.mutate(pull.headSha)}
          >
            Merge pull request
          </Button>
        )}
        {canClose && (
          <Button variant="outline" disabled={busy} onClick={() => close.mutate(undefined)}>
            Close pull request
          </Button>
        )}
      </div>
    </section>
  );
}
