import { hasRole } from '@devflow/shared';
import { Link, useSearchParams } from 'react-router';
import { Select } from '@/components/form-controls';
import { EmptyState, ErrorState, Loading, usePageTitle } from '@/components/states';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useLabels,
  useMembers,
  useProject,
  useProjectId,
  useStates,
} from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { LabelChip } from '../components/LabelChip';
import { useIssues } from '../hooks';

export function IssueListPage() {
  usePageTitle('Issues');
  const projectId = useProjectId();
  // Filters live in the URL, so a filtered list can be bookmarked and shared.
  const [params, setParams] = useSearchParams();
  const filters = {
    state: params.get('state') ?? '',
    label: params.get('label') ?? '',
    assignee: params.get('assignee') ?? '',
    q: params.get('q') ?? '',
  };
  const issues = useIssues(projectId, filters);
  const project = useProject(projectId);
  const states = useStates(projectId);
  const labels = useLabels(projectId);
  const members = useMembers(projectId);

  const setFilter = (name: string, value: string) => {
    setParams((old) => {
      const next = new URLSearchParams(old);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    });
  };
  const items = issues.data?.pages.flatMap((page) => page.items) ?? [];
  const filtered = Object.values(filters).some(Boolean);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Issues</h1>
        {project.data && hasRole(project.data.role, 'contributor') && (
          <Link to="new" className={buttonVariants()}>
            New issue
          </Link>
        )}
      </div>

      <form
        role="search"
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const q = new FormData(event.currentTarget).get('q');
          setFilter('q', typeof q === 'string' ? q.trim() : '');
        }}
      >
        <Input
          key={filters.q}
          name="q"
          aria-label="Search issues"
          placeholder="Search issues"
          defaultValue={filters.q}
          maxLength={200}
          className="max-w-xs"
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
        <Select
          aria-label="Filter by state"
          value={filters.state}
          onChange={(event) => setFilter('state', event.target.value)}
        >
          <option value="">All states</option>
          {states.data?.items.map((state) => (
            <option key={state.id} value={state.id}>
              {state.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by label"
          value={filters.label}
          onChange={(event) => setFilter('label', event.target.value)}
        >
          <option value="">All labels</option>
          {labels.data?.items.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by assignee"
          value={filters.assignee}
          onChange={(event) => setFilter('assignee', event.target.value)}
        >
          <option value="">Anyone</option>
          <option value="none">Unassigned</option>
          {members.data?.items.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.displayName}
            </option>
          ))}
        </Select>
      </form>

      {issues.isPending ? (
        <Loading />
      ) : issues.isError && items.length === 0 ? (
        <ErrorState message={issues.error.message} onRetry={() => void issues.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState>{filtered ? 'No issues match these filters.' : 'No issues yet.'}</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((issue) => (
            <li key={issue.id} className="p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={String(issue.number)} className="font-medium underline">
                  {issue.title}
                </Link>
                {issue.labels.map((label) => (
                  <LabelChip key={label.id} label={label} />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                #{issue.number} · {issue.state.name} · {issue.priority} · opened{' '}
                {formatDateTime(issue.createdAt)} by {issue.reporter.displayName}
              </p>
            </li>
          ))}
        </ul>
      )}

      {issues.hasNextPage && (
        <Button
          variant="outline"
          disabled={issues.isFetchingNextPage}
          onClick={() => void issues.fetchNextPage()}
        >
          Load more
        </Button>
      )}
    </section>
  );
}
