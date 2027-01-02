import type { Check, Pull } from '@devflow/shared';
import { CircleCheckIcon, CircleDashedIcon, CircleMinusIcon, CircleXIcon } from 'lucide-react';
import { ErrorState, Loading } from '@/components/states';
import { useProjectId } from '@/features/projects/hooks';
import { env } from '@/lib/env';
import { useChecks } from '../hooks';

const ICONS = {
  success: <CircleCheckIcon className="size-4 text-green-600" aria-hidden="true" />,
  failure: <CircleXIcon className="size-4 text-red-600" aria-hidden="true" />,
  neutral: <CircleMinusIcon className="size-4" aria-hidden="true" />,
  cancelled: <CircleMinusIcon className="size-4" aria-hidden="true" />,
  pending: <CircleDashedIcon className="size-4 text-amber-600" aria-hidden="true" />,
};

const stateOf = (check: Check) => check.conclusion ?? check.status.replace('_', ' ');

/** Where CI should send results: the API's own origin when it differs from the web app's. */
function apiOrigin(): string {
  return env.VITE_SOCKET_URL?.replace(/\/$/, '') ?? window.location.origin;
}

export function ChecksPanel({ pull }: { pull: Pull }) {
  const projectId = useProjectId();
  const { data, error, isPending, refetch } = useChecks(projectId, String(pull.number));
  const command = `curl -X POST ${apiOrigin()}/api/v1/projects/${projectId}/pulls/${String(pull.number)}/checks \\
  -H "Authorization: Bearer $DEVFLOW_TOKEN" -H "Content-Type: application/json" \\
  -d '{"headSha":"${pull.headSha}","name":"tests","status":"completed","conclusion":"failure"}'`;

  return (
    <section aria-labelledby="checks-title" className="space-y-2">
      <h2 id="checks-title" className="text-lg font-semibold">
        Checks
      </h2>
      {isPending ? (
        <Loading />
      ) : !data ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <p className="text-muted-foreground">No checks reported for the latest changes.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.items.map((check) => (
            <li key={check.id} className="flex flex-wrap items-center gap-2 p-2 text-sm">
              {ICONS[check.conclusion ?? 'pending']}
              <span className="font-medium">{check.name}</span>
              <span className="text-muted-foreground">{stateOf(check)}</span>
              {check.summary && <span>{check.summary}</span>}
              {check.detailsUrl && (
                <a
                  href={check.detailsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto underline"
                >
                  Details
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer">Report a check from CI</summary>
        <p className="my-2 text-muted-foreground">
          Create an API token with the <code>checks:write</code> scope, then run:
        </p>
        <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">{command}</pre>
      </details>
    </section>
  );
}
