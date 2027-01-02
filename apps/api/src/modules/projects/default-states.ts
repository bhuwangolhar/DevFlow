import type { StateCategory } from '@devflow/shared';

export const DEFAULT_WORKFLOW_STATES: readonly { name: string; category: StateCategory }[] = [
  { name: 'To do', category: 'todo' },
  { name: 'In progress', category: 'in_progress' },
  { name: 'Done', category: 'done' },
];
