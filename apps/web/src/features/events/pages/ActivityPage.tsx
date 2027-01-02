import { Link } from 'react-router';
import { EmptyState, ErrorState, Loading, usePageTitle } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useProjectId } from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { describeEvent } from '../describe';
import { useActivity } from '../hooks';

export function ActivityPage() {
  usePageTitle('Activity');
  const activity = useActivity(useProjectId());
  const items = activity.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">Activity</h1>
      {activity.isPending ? (
        <Loading />
      ) : activity.isError && items.length === 0 ? (
        <ErrorState message={activity.error.message} onRetry={() => void activity.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState>Nothing has happened yet. Create an issue to get started.</EmptyState>
      ) : (
        <ol className="divide-y rounded-lg border">
          {items.map((event) => (
            <li key={event.id} className="p-3 text-sm">
              <span className="font-medium">{event.actor.displayName}</span> {describeEvent(event)}{' '}
              {event.type.startsWith('pr.') ? (
                <span>
                  #{event.payload.number} {event.payload.title}
                </span>
              ) : (
                <Link to={`../issues/${String(event.payload.number)}`} className="underline">
                  #{event.payload.number} {event.payload.title}
                </Link>
              )}
              <p className="text-xs text-muted-foreground">{formatDateTime(event.createdAt)}</p>
            </li>
          ))}
        </ol>
      )}
      {activity.hasNextPage && (
        <Button
          variant="outline"
          disabled={activity.isFetchingNextPage}
          onClick={() => void activity.fetchNextPage()}
        >
          Load more
        </Button>
      )}
    </section>
  );
}
