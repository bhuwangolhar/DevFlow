import type { Pull } from '@devflow/shared';

export function StatusBadge({ pull }: { pull: Pick<Pull, 'status' | 'isDraft'> }) {
  return (
    <span className="rounded-full border px-2 text-xs font-medium">
      {pull.status === 'open' && pull.isDraft ? 'draft' : pull.status}
    </span>
  );
}
