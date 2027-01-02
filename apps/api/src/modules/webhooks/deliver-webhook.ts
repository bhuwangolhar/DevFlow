import { z } from 'zod';
import type { SecretBox } from '../../common/crypto/secret-box';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { defineJob, enqueue, handleJob, type JobHandler } from '../jobs';
import { BlockedTargetError } from './address-guard';
import { retryDelayMs } from './retry-schedule';
import { signPayload } from './signature';
import type { WebhookSender } from './webhook-sender';
import { createWebhooksRepository, type AttemptOutcome } from './webhooks.repository';

/**
 * Two kinds of retry. Job retries cover our own trouble (the database, a crash). A receiver
 * that fails gets a new, delayed job from the webhook retry schedule.
 */
export const deliverWebhook = defineJob({
  type: 'webhook.deliver',
  // `attempt` is how many had been made when the job was queued. The default covers jobs
  // queued before retries existed.
  schema: z.object({ deliveryId: z.uuid(), attempt: z.number().int().min(0).default(0) }),
});

/** For problems that waiting will not fix: no retry. */
const notSent = (reason: string): AttemptOutcome => ({
  status: 'failed',
  responseStatus: null,
  responseSnippet: reason,
  durationMs: null,
});

/** A short reason without the URL, which may carry a token. */
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return 'Request failed';
  if ((error.cause as Error | undefined)?.name === 'TimeoutError') return 'Timed out';
  const { code } = error as NodeJS.ErrnoException;
  return typeof code === 'string' ? `Request failed: ${code}` : 'Request failed';
}

export function createDeliveryHandler({
  db,
  secretBox,
  send,
  random = Math.random,
}: {
  db: Database;
  secretBox: SecretBox;
  send: WebhookSender;
  random?: () => number;
}): JobHandler {
  const repository = createWebhooksRepository(db);
  const unitOfWork = createUnitOfWork(db);

  /** The result and the next job commit together, so a retry cannot be lost or doubled. */
  function record(deliveryId: string, attempt: number, outcome: AttemptOutcome): Promise<void> {
    return unitOfWork(async (tx) => {
      const recorded = await createWebhooksRepository(tx).recordAttempt(
        deliveryId,
        attempt,
        outcome,
      );
      if (recorded && outcome.retryInMs !== undefined) {
        await enqueue(
          tx,
          deliverWebhook,
          { deliveryId, attempt: attempt + 1 },
          { delayMs: outcome.retryInMs },
        );
      }
    });
  }

  /** Turns a failed send into the next step of the schedule. */
  function scheduleRetry(outcome: AttemptOutcome, failures: number): AttemptOutcome {
    const retryInMs = retryDelayMs(failures, random);
    return retryInMs === null
      ? { ...outcome, status: 'dead' }
      : { ...outcome, status: 'pending', retryInMs };
  }

  async function attempt(
    url: string,
    secret: string,
    headers: Record<string, string>,
    body: string,
    signal: AbortSignal,
  ): Promise<AttemptOutcome> {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    try {
      const response = await send({
        url,
        body,
        signal,
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          'User-Agent': 'DevFlow-Webhooks',
          'X-DevFlow-Timestamp': timestamp,
          'X-DevFlow-Signature-256': signPayload(secret, timestamp, body),
        },
      });
      return {
        status: response.status >= 200 && response.status < 300 ? 'succeeded' : 'failed',
        responseStatus: response.status,
        responseSnippet: response.snippet,
        durationMs: elapsed(),
      };
    } catch (error) {
      if (error instanceof BlockedTargetError) return notSent(`Blocked: ${error.message}`);
      return { ...notSent(describeFailure(error)), durationMs: elapsed() };
    }
  }

  return handleJob(
    deliverWebhook,
    async (job, { signal }) => {
      const found = await repository.findForSending(job.deliveryId);
      if (!found) return; // Deleted.
      const { delivery, subscription } = found;
      // Finished, or this attempt was already recorded by an earlier run of the job.
      if (delivery.status !== 'pending' || delivery.attempts !== job.attempt) return;
      const finish = (outcome: AttemptOutcome) => record(delivery.id, job.attempt, outcome);

      if (!subscription.isActive) return finish(notSent('The webhook was disabled'));

      let secret: string;
      try {
        secret = secretBox.open(subscription.secretEncrypted);
      } catch {
        return finish(
          notSent('The signing secret cannot be read. Delete this webhook and add it again.'),
        );
      }

      const body = JSON.stringify(delivery.payload);
      const { type } = delivery.payload as { type: string };
      const headers = { 'X-DevFlow-Event': type, 'X-DevFlow-Delivery': delivery.id };
      const outcome = await attempt(subscription.url, secret, headers, body, signal);
      // Only a request that went out and did not succeed is worth repeating.
      const retryable = outcome.status === 'failed' && outcome.durationMs !== null;
      await finish(
        retryable ? scheduleRetry(outcome, job.attempt - delivery.retriesFrom + 1) : outcome,
      );
    },
    {
      onGiveUp: (tx, job) =>
        createWebhooksRepository(tx).abandon(
          job.deliveryId,
          job.attempt,
          'DevFlow could not run the delivery',
        ),
      onRetry: (tx, job) => createWebhooksRepository(tx).revive(job.deliveryId, job.attempt),
    },
  );
}
