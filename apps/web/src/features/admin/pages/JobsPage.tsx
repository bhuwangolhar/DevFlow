import { JOB_STATES, type AdminJob } from '@devflow/shared';
import { useState } from 'react';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { useJobs, useRetryJob } from '../hooks';

function JobRow({ job }: { job: AdminJob }) {
  const retry = useRetryJob();
  const stopped = job.status === 'failed' || job.status === 'dead';

  return (
    <li className="space-y-1 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <code className="font-medium">{job.type}</code>
        <span className={stopped ? 'text-destructive' : undefined}>{job.status}</span>
        <span className="text-muted-foreground">
          attempt {job.attempts} of {job.maxAttempts}, {formatDateTime(job.createdAt)}
        </span>
        {stopped && (
          <Button
            size="sm"
            variant="outline"
            disabled={retry.isPending}
            aria-label={`Retry ${job.type}`}
            onClick={() => retry.mutate(job.id)}
          >
            Retry
          </Button>
        )}
      </div>
      {job.lastError && <p className="break-words">{job.lastError}</p>}
      <code className="block text-xs break-all text-muted-foreground">
        {JSON.stringify(job.payload)}
      </code>
    </li>
  );
}

export function JobsPage() {
  const [status, setStatus] = useState('');
  const jobs = useJobs(status);
  const pages = jobs.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const counts = pages[0]?.counts;

  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">Background jobs</h1>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Status
          <select
            className="rounded-md border bg-background p-1"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All</option>
            {JOB_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
                {counts && ` (${String(counts[state])})`}
              </option>
            ))}
          </select>
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={jobs.isFetching}
          onClick={() => void jobs.refetch()}
        >
          Refresh
        </Button>
      </div>
      {jobs.isPending ? (
        <Loading />
      ) : !jobs.data ? (
        <ErrorState message={jobs.error.message} onRetry={() => void jobs.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState>No jobs with this status.</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </ul>
      )}
      {jobs.hasNextPage && (
        <Button
          variant="outline"
          disabled={jobs.isFetchingNextPage}
          onClick={() => void jobs.fetchNextPage()}
        >
          Load older
        </Button>
      )}
    </section>
  );
}
