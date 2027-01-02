import { useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import { ErrorState, Loading, usePageTitle } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { env } from '@/lib/env';
import { useSession } from '../session';

const OAUTH_ERRORS: Record<string, string> = {
  invalid_state: 'The sign-in link expired. Please try again.',
  access_denied: 'GitHub sign-in was cancelled.',
  github_failed: 'GitHub sign-in failed. Please try again.',
};

export function LoginPage() {
  usePageTitle('Sign in');
  const { status, signInDemo, retry } = useSession();
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/app';
  const oauthError = OAUTH_ERRORS[params.get('error') ?? ''];

  if (status === 'authenticated') return <Navigate to={from} replace />;
  if (status === 'loading') return <Loading label="Checking your session..." />;
  if (status === 'error') return <ErrorState message="Cannot reach the server." onRetry={retry} />;

  async function demo() {
    setBusy(true);
    try {
      await signInDemo();
    } catch (error) {
      toast.add({
        title: error instanceof Error ? error.message : 'Sign-in failed',
        type: 'error',
      });
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-sm space-y-4 py-8">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="text-muted-foreground">
        Issues, pull request review and a live timeline for small teams.
      </p>
      {oauthError && (
        <p role="alert" className="text-destructive">
          {oauthError}
        </p>
      )}
      <Button
        className="w-full"
        disabled={busy}
        onClick={() => {
          void demo();
        }}
      >
        Continue as demo user
      </Button>
      {busy && <Loading label="Signing in..." />}
      {/* A full page navigation: the API redirects to GitHub. */}
      <a
        href={`${env.VITE_API_BASE_URL}/v1/auth/github/start`}
        className={buttonVariants({ variant: 'outline', className: 'w-full' })}
      >
        Sign in with GitHub
      </a>
    </section>
  );
}
