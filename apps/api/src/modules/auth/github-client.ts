import { z } from 'zod';
import type { GitHubUserInput } from '../users';

export interface GitHubClient {
  authorizeUrl(state: string, redirectUri: string): string;
  fetchProfile(code: string, redirectUri: string): Promise<GitHubUserInput>;
}

export interface GitHubClientOptions {
  clientId: string;
  clientSecret: string;
  /** Overridden in tests to point at a mock server. */
  oauthBaseUrl?: string;
  apiBaseUrl?: string;
  timeoutMs?: number;
}

const tokenSchema = z.object({ access_token: z.string().min(1) });
const profileSchema = z.object({
  id: z.number().int().positive(),
  login: z.string().min(1),
  name: z.string().nullish(),
  avatar_url: z.string().nullish(),
});
const emailsSchema = z.array(
  z.object({ email: z.string(), primary: z.boolean(), verified: z.boolean() }),
);

export function createGitHubClient({
  clientId,
  clientSecret,
  oauthBaseUrl = 'https://github.com',
  apiBaseUrl = 'https://api.github.com',
  timeoutMs = 5000,
}: GitHubClientOptions): GitHubClient {
  async function getJson(url: string, init: RequestInit): Promise<unknown> {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(`GitHub request failed with ${String(response.status)}`);
    return response.json();
  }

  return {
    authorizeUrl(state, redirectUri) {
      const url = new URL('/login/oauth/authorize', oauthBaseUrl);
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'read:user user:email',
        state,
      }).toString();
      return url.toString();
    },

    async fetchProfile(code, redirectUri) {
      // The GitHub access token lives only inside this function: never stored, never logged.
      const { access_token: token } = tokenSchema.parse(
        await getJson(new URL('/login/oauth/access_token', oauthBaseUrl).toString(), {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: redirectUri,
          }),
        }),
      );
      const init = {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'devflow',
        },
      };
      const profile = profileSchema.parse(
        await getJson(new URL('/user', apiBaseUrl).toString(), init),
      );
      const emails = await getJson(new URL('/user/emails', apiBaseUrl).toString(), init)
        .then((body) => emailsSchema.parse(body))
        .catch(() => []);

      return {
        githubId: profile.id,
        login: profile.login,
        displayName: profile.name || profile.login,
        avatarUrl: profile.avatar_url ?? null,
        email: emails.find((item) => item.primary && item.verified)?.email ?? null,
      };
    },
  };
}
