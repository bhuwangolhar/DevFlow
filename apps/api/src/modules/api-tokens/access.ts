import { TOKEN_PREFIX, type TokenScope } from '@devflow/shared';
import type { RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../common/errors/app-error';
import type { ApiTokensService } from './api-tokens.service';

/**
 * Lets a route accept API tokens as well as sessions. Routes without it accept sessions only,
 * so a new route is closed to tokens until someone opens it.
 */
export function createAccess(sessionAuth: RequestHandler, tokens: ApiTokensService) {
  const byToken =
    (scope: TokenScope): RequestHandler =>
    async (req, res, next) => {
      const [scheme, value] = req.get('Authorization')?.split(' ') ?? [];
      if (scheme !== 'Bearer' || !value?.startsWith(TOKEN_PREFIX)) {
        throw new UnauthorizedError('An API token is required');
      }
      const found = await tokens.authenticate(value);
      if (!found) throw new UnauthorizedError('Invalid or expired API token');
      if (!found.scopes.includes(scope)) {
        throw new ForbiddenError(`The token lacks the ${scope} scope`);
      }
      res.locals.userId = found.userId;
      res.locals.tokenId = found.tokenId;
      next();
    };

  return {
    /** A signed-in user, or a token with this scope. */
    sessionOrToken(scope: TokenScope): RequestHandler {
      const token = byToken(scope);
      return (req, res, next) =>
        req.get('Authorization')?.startsWith(`Bearer ${TOKEN_PREFIX}`)
          ? token(req, res, next)
          : sessionAuth(req, res, next);
    },
    tokenOnly: byToken,
    sessionOnly: sessionAuth,
  };
}

export type Access = ReturnType<typeof createAccess>;

export function getTokenId(res: Response): string {
  const tokenId: unknown = res.locals.tokenId;
  if (typeof tokenId !== 'string') throw new Error('This route did not require an API token');
  return tokenId;
}
