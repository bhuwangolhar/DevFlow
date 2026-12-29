import type { Session } from '@devflow/shared';
import type { CookieOptions, Request, Response } from 'express';
import type { Logger } from 'pino';
import { toLogSafeError } from '../../common/errors/log-safe-error';
import { NotFoundError, UnauthorizedError } from '../../common/errors/app-error';
import type { Env } from '../../config/env';
import { getUserId } from './auth.middleware';
import { callbackRequest } from './auth.schemas';
import { REFRESH_TTL_DAYS, type AuthService, type IssuedSession } from './auth.service';
import type { GitHubClient } from './github-client';
import { randomToken, safeEqual } from './tokens';

export const REFRESH_COOKIE = 'devflow_refresh';
export const STATE_COOKIE = 'devflow_oauth_state';

export interface AuthControllerDependencies {
  service: AuthService;
  env: Env;
  logger: Logger;
  github: GitHubClient | undefined;
}

export function createAuthController({ service, env, logger, github }: AuthControllerDependencies) {
  const secure = env.APP_ORIGIN.startsWith('https://');
  const redirectUri = `${env.APP_ORIGIN}/api/v1/auth/github/callback`;
  const refreshCookie: CookieOptions = {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/api/v1/auth',
  };
  // Lax, not strict: the browser must send it when GitHub redirects back to us.
  const stateCookie: CookieOptions = {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/v1/auth/github',
    signed: true,
  };

  function setRefreshCookie(res: Response, token: string): void {
    res.cookie(REFRESH_COOKIE, token, {
      ...refreshCookie,
      maxAge: REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
  }

  function sendSession(res: Response, { refreshToken, ...session }: IssuedSession): void {
    setRefreshCookie(res, refreshToken);
    const body: Session = session;
    res.status(200).json(body);
  }

  function readRefreshCookie(req: Request): string | undefined {
    const cookies = req.cookies as Record<string, unknown>;
    const value = cookies[REFRESH_COOKIE];
    return typeof value === 'string' && value ? value : undefined;
  }

  function requireGitHub(): GitHubClient {
    if (!github) throw new NotFoundError('GitHub sign-in is not configured');
    return github;
  }

  const failed = (res: Response, reason: string): void => {
    res.redirect(`${env.APP_ORIGIN}/login?error=${reason}`);
  };

  return {
    githubStart: (_req: Request, res: Response): void => {
      const client = requireGitHub();
      const state = randomToken();
      res.cookie(STATE_COOKIE, state, { ...stateCookie, maxAge: 10 * 60 * 1000 });
      res.redirect(client.authorizeUrl(state, redirectUri));
    },

    githubCallback: async (req: Request, res: Response): Promise<void> => {
      const client = requireGitHub();
      const { code, state, error } = callbackRequest.data(req).query;
      const signed = req.signedCookies as Record<string, unknown>;
      const expected = signed[STATE_COOKIE];
      res.clearCookie(STATE_COOKIE, stateCookie);

      // Checked first: nothing else in the query is trusted until the state matches.
      if (typeof expected !== 'string' || !state || !safeEqual(state, expected)) {
        failed(res, 'invalid_state');
        return;
      }
      if (error || !code) {
        failed(res, 'access_denied');
        return;
      }
      try {
        const session = await service.signInWithGitHub(
          await client.fetchProfile(code, redirectUri),
        );
        setRefreshCookie(res, session.refreshToken);
        // No token in the URL: the web app calls refresh to get one.
        res.redirect(`${env.APP_ORIGIN}/app`);
      } catch (err) {
        logger.warn({ err: toLogSafeError(err) }, 'GitHub sign-in failed');
        failed(res, 'github_failed');
      }
    },

    demo: async (_req: Request, res: Response): Promise<void> => {
      if (!env.DEMO_MODE) throw new NotFoundError('Demo sign-in is disabled');
      sendSession(res, await service.signInAsDemo());
    },

    refresh: async (req: Request, res: Response): Promise<void> => {
      const token = readRefreshCookie(req);
      if (!token) throw new UnauthorizedError();
      // The cookie is not cleared on failure: another tab may have just set a newer one.
      sendSession(res, await service.refresh(token));
    },

    logout: async (req: Request, res: Response): Promise<void> => {
      const token = readRefreshCookie(req);
      if (token) await service.logout(token);
      res.clearCookie(REFRESH_COOKIE, refreshCookie);
      res.status(204).end();
    },

    me: async (_req: Request, res: Response): Promise<void> => {
      res.status(200).json(await service.currentUser(getUserId(res)));
    },
  };
}

export type AuthController = ReturnType<typeof createAuthController>;
