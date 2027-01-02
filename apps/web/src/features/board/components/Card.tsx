import type { Board } from '@devflow/shared';
import { useSortable } from '@dnd-kit/sortable';
import { GripVerticalIcon } from 'lucide-react';
import { Link } from 'react-router';
import { LabelChip } from '@/features/issues/components/LabelChip';
import { cn } from '@/lib/utils';

export function Card({
  card,
  canDrag,
}: {
  card: Board['columns'][number]['issues'][number];
  canDrag: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, disabled: !canDrag });

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(${String(transform.x)}px, ${String(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        'flex gap-1 rounded-lg border bg-card p-2',
        isDragging && 'relative z-10 shadow-lg',
      )}
    >
      {canDrag && (
        // A separate handle: the rest of the card still scrolls on touch screens.
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="cursor-grab touch-none self-start text-muted-foreground"
          aria-label={`Move issue ${String(card.number)}`}
          {...attributes}
          {...listeners}
        >
          <GripVerticalIcon className="size-4" aria-hidden="true" />
        </button>
      )}
      <div className="min-w-0 space-y-1">
        <Link to={`../issues/${String(card.number)}`} className="text-sm font-medium break-words">
          {card.title}
        </Link>
        <p className="text-xs text-muted-foreground">
          #{card.number} · {card.priority}
          {card.assignee && ` · ${card.assignee.displayName}`}
        </p>
        <div className="flex flex-wrap gap-1">
          {card.labels.map((label) => (
            <LabelChip key={label.id} label={label} />
          ))}
        </div>
      </div>
    </li>
  );
}
