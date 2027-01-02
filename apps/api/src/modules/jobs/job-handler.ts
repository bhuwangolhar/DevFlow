import type { Transaction } from '../../common/unit-of-work';
import { PermanentJobError, type JobDefinition } from './job-definition';

export interface JobContext {
  jobId: string;
  attempt: number;
  /** Aborted when the job runs out of time. Pass it to fetch and other long calls. */
  signal: AbortSignal;
}

export interface JobHandler {
  type: string;
  run: (payload: unknown, context: JobContext) => Promise<void>;
  /** The job will not run again: say so wherever someone is waiting for its result. */
  onGiveUp?: (tx: Transaction, payload: unknown) => Promise<void>;
  /** An operator queued the job again: undo what onGiveUp recorded. */
  onRetry?: (tx: Transaction, payload: unknown) => Promise<void>;
}

export interface JobHooks<T> {
  onGiveUp?: (tx: Transaction, payload: T) => Promise<void>;
  onRetry?: (tx: Transaction, payload: T) => Promise<void>;
}

/** Binds a definition to the code that does the work, validating the stored payload. */
export function handleJob<T>(
  definition: JobDefinition<T>,
  run: (payload: T, context: JobContext) => Promise<void>,
  hooks: JobHooks<T> = {},
): JobHandler {
  /** A payload that does not parse has no domain row to update. */
  const parsedHook = (hook: JobHooks<T>['onGiveUp']) =>
    hook &&
    (async (tx: Transaction, payload: unknown) => {
      const parsed = definition.schema.safeParse(payload);
      if (parsed.success) await hook(tx, parsed.data);
    });
  const onGiveUp = parsedHook(hooks.onGiveUp);
  const onRetry = parsedHook(hooks.onRetry);

  return {
    ...(onGiveUp && { onGiveUp }),
    ...(onRetry && { onRetry }),
    type: definition.type,
    run: (payload, context) => {
      const parsed = definition.schema.safeParse(payload);
      if (!parsed.success) {
        return Promise.reject(new PermanentJobError(`Invalid payload for ${definition.type}`));
      }
      return run(parsed.data, context);
    },
  };
}
