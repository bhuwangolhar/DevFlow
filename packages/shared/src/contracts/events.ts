import { z } from 'zod';
import { CHECK_CONCLUSIONS } from './checks';
import { userSummarySchema } from './issues';

const issueRef = { number: z.number().int(), title: z.string() };

const base = {
  id: z.number().int(),
  entityId: z.uuid(),
  actor: userSummarySchema,
  createdAt: z.iso.datetime(),
};

/** The payload is a snapshot taken at the time, and never contains bodies or comment text. */
export const eventPayloads = {
  'issue.created': z.object(issueRef),
  'issue.updated': z.object({ ...issueRef, fields: z.array(z.string()) }),
  'issue.moved': z.object({ ...issueRef, from: z.string(), to: z.string() }),
  'issue.commented': z.object({ ...issueRef, commentId: z.uuid() }),
  'pr.opened': z.object(issueRef),
  'pr.updated': z.object({ ...issueRef, headSha: z.string() }),
  'pr.review_submitted': z.object({
    ...issueRef,
    state: z.enum(['approved', 'changes_requested', 'commented']),
  }),
  'pr.commented': z.object({ ...issueRef, commentId: z.uuid() }),
  'pr.merged': z.object({ ...issueRef, closedIssues: z.array(z.number().int()) }),
  'pr.closed': z.object(issueRef),
  'check.completed': z.object({
    ...issueRef,
    name: z.string(),
    conclusion: z.enum(CHECK_CONCLUSIONS),
  }),
};

export const eventSchema = z
  .discriminatedUnion('type', [
    z.object({
      ...base,
      type: z.literal('issue.created'),
      payload: eventPayloads['issue.created'],
    }),
    z.object({
      ...base,
      type: z.literal('issue.updated'),
      payload: eventPayloads['issue.updated'],
    }),
    z.object({ ...base, type: z.literal('issue.moved'), payload: eventPayloads['issue.moved'] }),
    z.object({
      ...base,
      type: z.literal('issue.commented'),
      payload: eventPayloads['issue.commented'],
    }),
    z.object({ ...base, type: z.literal('pr.opened'), payload: eventPayloads['pr.opened'] }),
    z.object({ ...base, type: z.literal('pr.updated'), payload: eventPayloads['pr.updated'] }),
    z.object({
      ...base,
      type: z.literal('pr.review_submitted'),
      payload: eventPayloads['pr.review_submitted'],
    }),
    z.object({ ...base, type: z.literal('pr.commented'), payload: eventPayloads['pr.commented'] }),
    z.object({ ...base, type: z.literal('pr.merged'), payload: eventPayloads['pr.merged'] }),
    z.object({ ...base, type: z.literal('pr.closed'), payload: eventPayloads['pr.closed'] }),
    z.object({
      ...base,
      type: z.literal('check.completed'),
      payload: eventPayloads['check.completed'],
    }),
  ])
  .meta({ id: 'Event' });

export const eventListQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const eventListSchema = z
  .object({ items: z.array(eventSchema), nextCursor: z.number().int().nullable() })
  .meta({ id: 'EventList' });

export type EventType = keyof typeof eventPayloads;
export type EventPayload<T extends EventType> = z.infer<(typeof eventPayloads)[T]>;
export type ActivityEvent = z.infer<typeof eventSchema>;
export type EventListQuery = z.infer<typeof eventListQuerySchema>;
