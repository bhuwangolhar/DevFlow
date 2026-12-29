import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';

export const GOOD_CODE = 'good-code';

/** A real HTTP server, so tests exercise the actual client, headers and parsing. */
export async function startMockGitHub() {
  const profile = { id: 4242, login: 'octo', name: 'Octo Cat', avatar_url: null };
  const calls: string[] = [];
  const app = express();
  app.use(express.json());

  app.post('/login/oauth/access_token', (req, res) => {
    calls.push('token');
    const { code, client_secret: secret } = req.body as Record<string, string>;
    // GitHub reports a bad code with status 200 and an error body.
    if (code !== GOOD_CODE || secret !== 'mock-secret') {
      res.json({ error: 'bad_verification_code' });
      return;
    }
    res.json({ access_token: 'gho_mock', token_type: 'bearer' });
  });
  app.use((req, res, next) => {
    if (req.get('Authorization') === 'Bearer gho_mock') next();
    else res.status(401).json({});
  });
  app.get('/user', (_req, res) => {
    calls.push('user');
    res.json(profile);
  });
  app.get('/user/emails', (_req, res) => {
    res.json([
      { email: 'old@example.com', primary: false, verified: true },
      { email: 'octo@example.com', primary: true, verified: true },
    ]);
  });

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;

  return {
    url,
    profile,
    calls,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}
