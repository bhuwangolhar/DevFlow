import type { ApiToken, CreateToken, TokenScope } from '@devflow/shared';
import { NotFoundError, UnprocessableError } from '../../common/errors/app-error';
import type { Database } from '../../db/client';
import { createApiTokensRepository, type ApiTokenRow } from './api-tokens.repository';
import { hashApiToken, newToken, prefixOf } from './token-format';

const MAX_ACTIVE_TOKENS = 20;

const toDto = (row: ApiTokenRow): ApiToken => ({
  id: row.id,
  name: row.name,
  prefix: row.tokenPrefix,
  scopes: row.scopes as TokenScope[],
  expiresAt: row.expiresAt.toISOString(),
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

export function createApiTokensService(db: Database) {
  const repository = createApiTokensRepository(db);

  return {
    async create(userId: string, { name, scopes, expiresInDays }: CreateToken) {
      if ((await repository.countActive(userId)) >= MAX_ACTIVE_TOKENS) {
        throw new UnprocessableError('Revoke a token before creating another');
      }
      const token = newToken();
      const row = await repository.insert({
        userId,
        name,
        scopes,
        expiresInDays,
        tokenPrefix: prefixOf(token),
        tokenHash: hashApiToken(token),
      });
      // The only time the token leaves the server.
      return { ...toDto(row), token };
    },

    async list(userId: string): Promise<ApiToken[]> {
      return (await repository.listActive(userId)).map(toDto);
    },

    async revoke(userId: string, tokenId: string): Promise<void> {
      if (!(await repository.revoke(userId, tokenId))) throw new NotFoundError('Token not found');
    },

    /** Undefined for an unknown, expired or revoked token. */
    async authenticate(token: string) {
      const row = await repository.findActiveByHash(hashApiToken(token));
      if (!row) return undefined;
      await repository.touch(row.id);
      return { tokenId: row.id, userId: row.userId, scopes: row.scopes as TokenScope[] };
    },
  };
}

export type ApiTokensService = ReturnType<typeof createApiTokensService>;
