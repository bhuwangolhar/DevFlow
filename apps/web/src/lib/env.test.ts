import { describe, expect, it } from 'vitest';
import { parseWebEnv } from './env';

describe('parseWebEnv', () => {
  it('defaults the API base to /api', () => {
    expect(parseWebEnv({}).VITE_API_BASE_URL).toBe('/api');
  });

  it.each(['https://api.example.com', '//api.example.com'])('rejects cross-origin %s', (value) => {
    expect(() => parseWebEnv({ VITE_API_BASE_URL: value })).toThrow(/same-origin/);
  });
});
