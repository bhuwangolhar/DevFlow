import { NavLink, Outlet } from 'react-router';
import { ErrorState, Loading } from '@/components/states';
import { useLiveProject } from '@/features/live/useLiveProject';
import { useProject, useProjectId } from '../hooks';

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
        {['Activity', 'Board', 'Issues', 'Settings'].map((name) => (
          <NavLink key={name} to={name.toLowerCase()} className="aria-[current=page]:font-semibold">
            {name}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
