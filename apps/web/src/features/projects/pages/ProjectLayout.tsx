import { NavLink, Outlet } from 'react-router';
import { ErrorState, Loading } from '@/components/states';
import { useProject, useProjectId } from '../hooks';

export function ProjectLayout() {
  const { data, error, isPending, refetch } = useProject(useProjectId());

  if (isPending) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-4">
      <header>
        <p className="text-xl font-semibold">{data.name}</p>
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
