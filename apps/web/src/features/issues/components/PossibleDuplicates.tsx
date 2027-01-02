import type { Duplicates } from '@devflow/shared';
import { Link } from 'react-router';

/** Shows nothing at all when there is nothing to warn about. */
export function PossibleDuplicates({
  projectId,
  items,
  newTab = false,
}: {
  projectId: string;
  items: Duplicates['items'];
  /** Keeps a half-written form open. */
  newTab?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-live="polite" className="space-y-1 rounded-lg border p-3 text-sm">
      <h2 className="font-semibold">Possible duplicates</h2>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.number}>
            <Link
              className="underline"
              to={`/app/projects/${projectId}/issues/${String(item.number)}`}
              {...(newTab && { target: '_blank', rel: 'noreferrer' })}
            >
              #{item.number} {item.title}
            </Link>
            {item.isClosed && <span className="text-muted-foreground"> (closed)</span>}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Suggested by AI — may be wrong</p>
    </section>
  );
}
