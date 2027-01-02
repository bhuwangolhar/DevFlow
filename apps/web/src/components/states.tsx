import { useEffect, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useIsSlow } from '@/lib/useIsSlow';

export function Loading({ label = 'Loading...' }: { label?: string }) {
  const isSlow = useIsSlow(true);
  return (
    <p role="status" className="text-muted-foreground">
      {isSlow ? 'Server is waking up (about 1 min). Please wait...' : label}
    </p>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-2">
      <p className="text-destructive">{message}</p>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed p-6 text-muted-foreground">{children}</p>;
}

export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · DevFlow`;
  }, [title]);
}
