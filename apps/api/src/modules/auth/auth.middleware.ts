import { PROJECT_SLUG } from '@devflow/shared';
import type { RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../common/errors/app-error';
import { verifyAccessToken } from './tokens';

/**
 * For cookie-authenticated writes. A cross-site form cannot set this header, and a cross-site
 * fetch that does needs a CORS preflight, which only listed origins pass.
 */
export const requireCsrfHeader: RequestHandler = (req, _res, next) => {
  if (req.get('X-Requested-With') !== `${PROJECT_SLUG}-web`) {
    next(new ForbiddenError('Missing X-Requested-With header'));
    return;
  }
  next();
};

export function createRequireAuth(accessSecret: string): RequestHandler {
  return (req, res, next) => {
    const [scheme, token] = req.get('Authorization')?.split(' ') ?? [];
    const userId =
      scheme === 'Bearer' && token ? verifyAccessToken(token, accessSecret) : undefined;
    if (!userId) {
      next(new UnauthorizedError());
      return;
    }
    res.locals.userId = userId;
    next();
  };
}

export function getUserId(res: Response): string {
  const userId: unknown = res.locals.userId;
  if (typeof userId !== 'string') throw new Error('requireAuth did not run for this route');
  return userId;
}
