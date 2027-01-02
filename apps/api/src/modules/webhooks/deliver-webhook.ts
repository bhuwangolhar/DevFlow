import { z } from 'zod';
import type { SecretBox } from '../../common/crypto/secret-box';
import type { Database } from '../../db/client';
import { defineJob, handleJob, type JobHandler } from '../jobs';
import { signPayload } from './signature';
import type { WebhookSender } from './webhook-sender';
import { createWebhooksRepository, type AttemptOutcome } from './webhooks.repository';

/**
 * Job retries cover our own trouble (the database, a crash). A receiver that answers
 * badly is recorded as failed; its retry schedule arrives in Step 27.
 */
export const deliverWebhook = defineJob({
  type: 'webhook.deliver',
  schema: z.object({ deliveryId: z.uuid() }),
});

const notSent = (reason: string): AttemptOutcome => ({
  status: 'failed',
  responseStatus: null,
  responseSnippet: reason,
  durationMs: null,
});

/** A short reason without the URL, which may carry a token. */
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return 'Request failed';
  if (error.name === 'TimeoutError') return 'Timed out';
  const code = (error.cause as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? `Request failed: ${code}` : 'Request failed';
}

export function createDeliveryHandler({
  db,
  secretBox,
  send,
}: {
  db: Database;
  secretBox: SecretBox;
  send: WebhookSender;
}): JobHandler {
  const repository = createWebhooksRepository(db);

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
      return { ...notSent(describeFailure(error)), durationMs: elapsed() };
    }
  }

  return handleJob(deliverWebhook, async ({ deliveryId }, { signal }) => {
    const found = await repository.findForSending(deliveryId);
    // Deleted, or already sent by an earlier run of this job.
    if (found?.delivery.status !== 'pending') return;
    const { delivery, subscription } = found;

    if (!subscription.isActive) {
      return repository.recordAttempt(deliveryId, notSent('The webhook was disabled'));
    }

    let secret: string;
    try {
      secret = secretBox.open(subscription.secretEncrypted);
    } catch {
      return repository.recordAttempt(
        deliveryId,
        notSent('The signing secret cannot be read. Delete this webhook and add it again.'),
      );
    }

    const body = JSON.stringify(delivery.payload);
    const { type } = delivery.payload as { type: string };
    const headers = { 'X-DevFlow-Event': type, 'X-DevFlow-Delivery': delivery.id };
    await repository.recordAttempt(
      deliveryId,
      await attempt(subscription.url, secret, headers, body, signal),
    );
  });
}
