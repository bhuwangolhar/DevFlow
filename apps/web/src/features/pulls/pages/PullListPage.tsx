import { hasRole, PULL_STATUSES } from '@devflow/shared';
import { Link, useSearchParams } from 'react-router';
import { Select } from '@/components/form-controls';
import { EmptyState, ErrorState, Loading, usePageTitle } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { DiffStat } from '../components/DiffStat';
import { StatusBadge } from '../components/StatusBadge';
import { usePulls } from '../hooks';

export function PullListPage() {
  usePageTitle('Pull requests');
  const projectId = useProjectId();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const pulls = usePulls(projectId, status);
  const project = useProject(projectId);
  const items = pulls.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Pull requests</h1>
        {project.data && hasRole(project.data.role, 'contributor') && (
          <Link to="new" className={buttonVariants()}>
            New pull request
          </Link>
        )}
      </div>
      <Select
        aria-label="Filter by status"
        value={status}
        onChange={(event) => setParams(event.target.value ? { status: event.target.value } : {})}
      >
        <option value="">All</option>
        {PULL_STATUSES.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </Select>
      {pulls.isPending ? (
        <Loading />
      ) : pulls.isError && items.length === 0 ? (
        <ErrorState message={pulls.error.message} onRetry={() => void pulls.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState>No pull requests here.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((pull) => (
            <li key={pull.id} className="p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={String(pull.number)} className="font-medium underline">
                  {pull.title}
                </Link>
                <StatusBadge pull={pull} />
                <DiffStat {...pull.stats} />
              </div>
              <p className="text-xs text-muted-foreground">
                #{pull.number} · {pull.sourceBranch} → {pull.targetBranch} · opened{' '}
                {formatDateTime(pull.createdAt)} by {pull.author.displayName}
              </p>
            </li>
          ))}
        </ul>
      )}
      {pulls.hasNextPage && (
        <Button
          variant="outline"
          disabled={pulls.isFetchingNextPage}
          onClick={() => void pulls.fetchNextPage()}
        >
          Load more
        </Button>
      )}
    </section>
  );
}
