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
}

/** Binds a definition to the code that does the work, validating the stored payload. */
export function handleJob<T>(
  definition: JobDefinition<T>,
  run: (payload: T, context: JobContext) => Promise<void>,
): JobHandler {
  return {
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
