import type { ActivityEvent } from '@devflow/shared';

const FIELD_NAMES: Record<string, string> = {
  title: 'title',
  body: 'description',
  priority: 'priority',
  assigneeId: 'assignee',
  labelIds: 'labels',
};

/** The words between the actor's name and the issue link. */
export function describeEvent(event: ActivityEvent): string {
  switch (event.type) {
    case 'issue.created':
      return 'opened';
    case 'issue.updated': {
      const fields = event.payload.fields.map((field) => FIELD_NAMES[field] ?? field);
      return `changed the ${fields.join(', ')} of`;
    }
    case 'issue.moved': {
      const { from, to } = event.payload;
      return from === to ? `reordered in ${to}` : `moved from ${from} to ${to}`;
    }
    case 'issue.commented':
      return 'commented on';
    case 'pr.opened':
      return 'opened pull request';
    case 'pr.updated':
      return 'updated pull request';
    case 'pr.review_submitted':
      return {
        approved: 'approved',
        changes_requested: 'requested changes on',
        commented: 'reviewed',
      }[event.payload.state];
    case 'pr.commented':
      return 'commented on pull request';
    case 'pr.merged':
      return 'merged';
    case 'pr.closed':
      return 'closed pull request';
    case 'check.completed':
      return `reported ${event.payload.name}: ${event.payload.conclusion} on`;
  }
}
