import type { ActivityEvent } from '@devflow/shared';
import { describe, expect, it } from 'vitest';
import { describeEvent } from './describe';

const base = {
  id: 1,
  entityId: '11111111-1111-4111-8111-111111111111',
  actor: { id: 'u', login: 'u', displayName: 'U', avatarUrl: null },
  createdAt: '2026-12-26T10:00:00.000Z',
};
const ref = { number: 1, title: 't' };

describe('describeEvent', () => {
  it.each<[ActivityEvent, string]>([
    [{ ...base, type: 'issue.created', payload: ref }, 'opened'],
    [
      { ...base, type: 'issue.updated', payload: { ...ref, fields: ['body', 'assigneeId'] } },
      'changed the description, assignee of',
    ],
    [
      { ...base, type: 'issue.moved', payload: { ...ref, from: 'To do', to: 'Done' } },
      'moved from To do to Done',
    ],
    [
      { ...base, type: 'issue.moved', payload: { ...ref, from: 'Done', to: 'Done' } },
      'reordered in Done',
    ],
  ])('words %o', (event, text) => {
    expect(describeEvent(event)).toBe(text);
  });
});
