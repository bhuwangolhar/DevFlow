import type { Board } from '@devflow/shared';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { cn } from '@/lib/utils';
import { Card } from './Card';

export function Column({
  column,
  canDrag,
  isAllowed,
}: {
  column: Board['columns'][number];
  canDrag: boolean;
  /** False while dragging a card that may not be dropped here. */
  isAllowed: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.state.id, disabled: !isAllowed });

  return (
    <section
      ref={setNodeRef}
      aria-label={column.state.name}
      className={cn(
        'flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-muted p-2',
        isOver && 'ring-2 ring-ring',
        !isAllowed && 'opacity-40',
      )}
    >
      <h2 className="text-sm font-semibold">
        {column.state.name} <span className="text-muted-foreground">{column.issues.length}</span>
      </h2>
      <SortableContext
        items={column.issues.map((card) => card.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul className="flex min-h-16 flex-col gap-2">
          {column.issues.map((card) => (
            <Card key={card.id} card={card} canDrag={canDrag} />
          ))}
        </ul>
      </SortableContext>
      {column.issues.length === 0 && (
        <p className="text-xs text-muted-foreground">No issues here.</p>
      )}
      {column.hasMore && (
        <p className="text-xs text-muted-foreground">
          Showing the first 200. Use the issue list to see the rest.
        </p>
      )}
    </section>
  );
}
