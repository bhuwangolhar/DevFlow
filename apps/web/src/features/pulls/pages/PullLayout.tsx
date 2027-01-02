import { NavLink, Outlet, useOutletContext, useParams } from 'react-router';
import type { Pull } from '@devflow/shared';
import { ErrorState, Loading, usePageTitle } from '@/components/states';
import { useProjectId } from '@/features/projects/hooks';
import { DiffStat } from '../components/DiffStat';
import { StatusBadge } from '../components/StatusBadge';
import { usePull } from '../hooks';

export const usePullContext = () => useOutletContext<Pull>();

export function PullLayout() {
  const { number = '' } = useParams();
  const { data: pull, error, isPending, refetch } = usePull(useProjectId(), number);
  usePageTitle(pull ? `${pull.title} #${String(pull.number)}` : 'Pull request');

  if (isPending) return <Loading />;
  if (!pull) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  return (
    <article className="space-y-3">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold break-words">
          {pull.title} <span className="text-muted-foreground">#{pull.number}</span>
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <StatusBadge pull={pull} />
          {pull.author.displayName} wants to merge <code>{pull.sourceBranch}</code> into{' '}
          <code>{pull.targetBranch}</code>
          <span>
            · head <code>{pull.headSha.slice(0, 7)}</code>
          </span>
        </p>
      </header>
      <nav aria-label="Pull request" className="flex items-center gap-4 border-b pb-2">
        <NavLink to="." end className="aria-[current=page]:font-semibold">
          Conversation
        </NavLink>
        <NavLink to="files" className="aria-[current=page]:font-semibold">
          Files changed ({pull.stats.files})
        </NavLink>
        <span className="ml-auto">
          <DiffStat {...pull.stats} />
        </span>
      </nav>
      <Outlet context={pull} />
    </article>
  );
}
