import { hasRole, type Pull, type PrSummaryView } from '@devflow/shared';
import { ErrorState, Loading } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { formatDateTime } from '@/lib/format';
import { useRegenerateSummary, useSummary } from '../hooks';

function Items({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="list-disc pl-5 text-sm">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Model output is shown as plain text: no Markdown, links or HTML from it are rendered. */
function SummaryText({ summary }: { summary: NonNullable<PrSummaryView['summary']> }) {
  const { result } = summary;
  return (
    <div className="space-y-2">
      {summary.isStale && (
        <p className="text-sm font-medium">
          Out of date: this describes the earlier head <code>{summary.headSha.slice(0, 7)}</code>.
        </p>
      )}
      <p className="text-sm break-words whitespace-pre-wrap">{result.summary}</p>
      <p className="text-sm">
        Type: {result.changeType}. Risk: {result.riskLevel}.
      </p>
      <Items title="Risk notes" items={result.riskNotes} />
      <Items title="Suggested tests" items={result.suggestedTests} />
      <p className="text-xs text-muted-foreground">
        {summary.provider === 'mock' ? 'Demo provider, not a real model' : summary.model},{' '}
        {formatDateTime(summary.generatedAt)}
        {summary.omittedFiles > 0 && `. Files not read in full: ${String(summary.omittedFiles)}`}
      </p>
    </div>
  );
}

export function AiSummaryCard({ pull }: { pull: Pull }) {
  const projectId = useProjectId();
  const number = String(pull.number);
  const role = useProject(projectId).data?.role ?? 'viewer';
  const view = useSummary(projectId, number);
  const regenerate = useRegenerateSummary(projectId, number);
  const canAsk = pull.status === 'open' && hasRole(role, 'contributor');

  return (
    <section aria-labelledby="ai-title" className="space-y-2 rounded-lg border p-4">
      <h2 id="ai-title" className="text-lg font-semibold">
        AI summary
      </h2>
      <p className="text-xs text-muted-foreground">AI-generated — may be wrong</p>
      {view.isPending ? (
        <Loading />
      ) : !view.data ? (
        <ErrorState message={view.error.message} onRetry={() => void view.refetch()} />
      ) : (
        <>
          {view.data.status === 'pending' && (
            <p role="status" className="text-sm">
              Writing the summary…
            </p>
          )}
          {view.data.status === 'failed' && (
            <p role="alert" className="text-sm text-destructive">
              {view.data.error}
            </p>
          )}
          {view.data.status === 'none' && !view.data.summary && (
            <p className="text-sm text-muted-foreground">No summary yet.</p>
          )}
          {view.data.summary && <SummaryText summary={view.data.summary} />}
          {canAsk && view.data.status !== 'pending' && (
            <Button
              size="sm"
              variant="outline"
              disabled={regenerate.isPending}
              onClick={() => regenerate.mutate(undefined)}
            >
              {view.data.status === 'none' ? 'Generate' : 'Regenerate'}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
