import { randomBytes } from 'node:crypto';
import {
  deliverySchema,
  webhookSchema,
  type CreateWebhook,
  type CreatedWebhook,
  type DeliveryListQuery,
  type UpdateWebhook,
  type Webhook,
} from '@devflow/shared';
import type { SecretBox } from '../../common/crypto/secret-box';
import { NotFoundError, UnprocessableError } from '../../common/errors/app-error';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { createProjectCatalog } from '../projects';
import {
  createWebhooksRepository,
  type DeliveryRow,
  type SubscriptionRow,
} from './webhooks.repository';

export const MAX_WEBHOOKS_PER_PROJECT = 10;

// Parsing drops everything the contract does not name, the encrypted secret included.
const toDto = (row: SubscriptionRow): Webhook =>
  webhookSchema.parse({ ...row, createdAt: row.createdAt.toISOString() });

const toDeliveryDto = (row: DeliveryRow) =>
  deliverySchema.parse({
    ...row,
    eventType: (row.payload as { type: string }).type,
    createdAt: row.createdAt.toISOString(),
  });

const notFound = () => new NotFoundError('Webhook not found');

export interface WebhooksServiceOptions {
  db: Database;
  secretBox: SecretBox;
  /** False on a public deployment until outbound addresses are checked (Step 27). */
  enabled: boolean;
}

export function createWebhooksService({ db, secretBox, enabled }: WebhooksServiceOptions) {
  const unitOfWork = createUnitOfWork(db);
  const repository = createWebhooksRepository(db);

  function assertEnabled(): void {
    if (!enabled) {
      throw new UnprocessableError(
        'Webhooks are switched off on this deployment until address checks are in place',
      );
    }
  }

  return {
    async list(projectId: string): Promise<Webhook[]> {
      return (await repository.list(projectId)).map(toDto);
    },

    async create(projectId: string, userId: string, input: CreateWebhook): Promise<CreatedWebhook> {
      assertEnabled();
      const secret = `whsec_${randomBytes(32).toString('base64url')}`;
      const row = await unitOfWork(async (tx) => {
        // Parallel requests take turns, so the limit cannot be overshot.
        await createProjectCatalog(tx).lockSequence(projectId);
        const scoped = createWebhooksRepository(tx);
        if ((await scoped.list(projectId)).length >= MAX_WEBHOOKS_PER_PROJECT) {
          throw new UnprocessableError(
            `A project can have at most ${String(MAX_WEBHOOKS_PER_PROJECT)} webhooks`,
          );
        }
        return scoped.insert({
          projectId,
          createdBy: userId,
          url: input.url,
          eventTypes: input.eventTypes,
          secretEncrypted: secretBox.seal(secret),
        });
      });
      return { ...toDto(row), secret };
    },

    async update(projectId: string, id: string, patch: UpdateWebhook): Promise<Webhook> {
      // Switching one off is always allowed.
      if (patch.url !== undefined || patch.isActive === true) assertEnabled();
      const row = await repository.update(projectId, id, patch);
      if (!row) throw notFound();
      return toDto(row);
    },

    async remove(projectId: string, id: string): Promise<void> {
      if (!(await repository.delete(projectId, id))) throw notFound();
    },

    async deliveries(projectId: string, id: string, { cursor, limit }: DeliveryListQuery) {
      if (!(await repository.find(projectId, id))) throw notFound();
      const rows = await repository.listDeliveries(id, limit, cursor);
      const items = rows.slice(0, limit).map(toDeliveryDto);
      return { items, nextCursor: rows.length > limit ? (items.at(-1)?.eventId ?? null) : null };
    },
  };
}

export type WebhooksService = ReturnType<typeof createWebhooksService>;
