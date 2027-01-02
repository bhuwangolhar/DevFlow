import { vi } from 'vitest';

type Reply = [status: number, body?: unknown];

/** Stubs fetch with a table of "METHOD /path" replies and records what was called. */
export function fakeApi(replies: Record<string, Reply>) {
  const calls: { key: string; body: string | undefined }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${url.replace(/^\/api/, '')}`;
      calls.push({ key, body: init.body as string | undefined });
      const [status, body] = replies[key] ?? [
        404,
        { error: { code: 'NOT_FOUND', message: `No fake for ${key}` } },
      ];
      return Promise.resolve(
        new Response(status === 204 ? null : JSON.stringify(body), { status }),
      );
    }),
  );
  return calls;
}
