import { generateKeyBetween } from 'fractional-indexing';
import type { Transaction } from '../../common/unit-of-work';
import { createProjectCatalog } from '../projects';
import { createIssuesRepository } from './issues.repository';

export interface ClosedIssue {
  id: string;
  number: number;
  title: string;
  from: string;
  to: string;
}

/**
 * Moves the named open issues to the first "done" column, inside the caller's transaction.
 * Numbers that are not issues of this project (including pull requests) are ignored.
 * The caller records the events, after its other writes.
 */
export async function closeIssues(
  tx: Transaction,
  projectId: string,
  numbers: readonly number[],
): Promise<ClosedIssue[]> {
  if (numbers.length === 0) return [];
  const catalog = createProjectCatalog(tx);
  const repository = createIssuesRepository(tx);
  await catalog.lockSequence(projectId);

  const states = await catalog.listStates(projectId);
  const done = states.find((state) => state.category === 'done');
  if (!done) return [];

  const closed: ClosedIssue[] = [];
  for (const number of [...numbers].sort((a, b) => a - b)) {
    const issue = await repository.lockByNumber(projectId, number);
    if (!issue || issue.closedAt) continue;
    await repository.update(issue.id, {
      stateId: done.id,
      boardRank: generateKeyBetween(await repository.lastRank(projectId, done.id), null),
      closed: 'now',
    });
    const from = states.find((state) => state.id === issue.stateId)?.name ?? '';
    closed.push({ id: issue.id, number, title: issue.title, from, to: done.name });
  }
  return closed;
}
