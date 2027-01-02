import { canTransition, hasRole } from '@devflow/shared';
import {
  closestCorners,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useState } from 'react';
import { ErrorState, Loading, usePageTitle } from '@/components/states';
import { useProject, useProjectId } from '@/features/projects/hooks';
import { Column } from '../components/Column';
import { useBoard, useMoveCard } from '../hooks';
import { planMove } from '../move';

export function BoardPage() {
  usePageTitle('Board');
  const projectId = useProjectId();
  const board = useBoard(projectId);
  const project = useProject(projectId);
  const move = useMoveCard(projectId);
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(
    // A small distance, so a click on the handle is not a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (board.isPending) return <Loading />;
  if (!board.data) {
    return <ErrorState message={board.error.message} onRetry={() => void board.refetch()} />;
  }

  const { columns } = board.data;
  const canDrag = !!project.data && hasRole(project.data.role, 'contributor');
  const origin = columns.find((column) => column.issues.some((card) => card.id === dragging));

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    if (!board.data || !over) return;
    const planned = planMove(board.data, String(active.id), String(over.id));
    if (planned) move.mutate(planned);
  }

  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">Board</h1>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => setDragging(String(active.id))}
        onDragCancel={() => setDragging(null)}
        onDragEnd={onDragEnd}
      >
        <div className="flex items-start gap-3 overflow-x-auto pb-2">
          {columns.map((column) => (
            <Column
              key={column.state.id}
              column={column}
              canDrag={canDrag}
              isAllowed={!origin || canTransition(origin.state.category, column.state.category)}
            />
          ))}
        </div>
      </DndContext>
    </section>
  );
}
