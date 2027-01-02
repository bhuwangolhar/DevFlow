import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { useAdminStatus } from '@/features/admin/hooks';
import { useSession } from '@/features/auth/session';

/** Rendered only when signed in, so the question is never asked anonymously. */
function AdminLink() {
  const admin = useAdminStatus();
  if (!admin.data?.isAdmin) return null;
  return (
    <Link to="/app/admin/jobs" className="text-sm underline">
      Jobs
    </Link>
  );
}

export function ProtectedLayout() {
  const { status, user, signOut, retry } = useSession();
  const location = useLocation();

  if (status === 'loading' || status === 'error') {
    return (
      <div className="p-6">
        {status === 'loading' ? (
          <Loading />
        ) : (
          <ErrorState message="Cannot reach the server." onRetry={retry} />
        )}
      </div>
    );
  }
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="flex items-center gap-4 border-b p-4">
        <Link to="/app/projects" className="font-semibold">
          DevFlow
        </Link>
        <Link to="/app/tokens" className="text-sm underline">
          API tokens
        </Link>
        <AdminLink />
        <span className="ml-auto flex items-center gap-2 text-sm">
          {user?.avatarUrl && <img src={user.avatarUrl} alt="" className="size-6 rounded-full" />}
          {user?.displayName}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            signOut().catch(() => toast.add({ title: 'Sign-out failed', type: 'error' }));
          }}
        >
          Sign out
        </Button>
      </header>
      <main className="mx-auto max-w-4xl p-4">
        <Outlet />
      </main>
    </div>
  );
}
