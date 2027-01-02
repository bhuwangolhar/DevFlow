import { NavLink, Outlet } from 'react-router';
import { ErrorState, Loading } from '@/components/states';
import { useLiveProject } from '@/features/live/useLiveProject';
import { useProject, useProjectId } from '../hooks';

const TABS = [
  ['activity', 'Activity'],
  ['board', 'Board'],
  ['issues', 'Issues'],
  ['pulls', 'Pull requests'],
  ['settings', 'Settings'],
] as const;

export function ProjectLayout() {
  const projectId = useProjectId();
  const { data, error, isPending, refetch } = useProject(projectId);
  const live = useLiveProject(projectId);

  if (isPending) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-4">
      <header>
        <p className="flex items-center gap-2 text-xl font-semibold">
          {data.name}
          <span role="status" className="text-xs font-normal text-muted-foreground">
            {live ? 'Live' : 'Offline'}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">{data.description}</p>
      </header>
      <nav aria-label="Project" className="flex gap-4 border-b pb-2">
        {TABS.map(([path, label]) => (
          <NavLink key={path} to={path} className="aria-[current=page]:font-semibold">
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
