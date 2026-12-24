import { describe, expect, it } from 'vitest';
import { parseWebEnv } from './env';

describe('parseWebEnv', () => {
  it('defaults the API base to /api when omitted or empty', () => {
    expect(parseWebEnv({}).VITE_API_BASE_URL).toBe('/api');
    expect(parseWebEnv({ VITE_API_BASE_URL: '' }).VITE_API_BASE_URL).toBe('/api');
    expect(parseWebEnv({ VITE_API_BASE_URL: '   ' }).VITE_API_BASE_URL).toBe('/api');
  });

  it('accepts and normalizes http(s) origins', () => {
    expect(
      parseWebEnv({ VITE_API_BASE_URL: 'https://api.workhub.bhuvangolhar.space/' })
        .VITE_API_BASE_URL,
    ).toBe('https://api.workhub.bhuvangolhar.space');
  });

  it.each(['//api.example.com', 'ftp://api.example.com', 'not-a-url'])(
    'rejects invalid base %s',
    (value) => {
      expect(() => parseWebEnv({ VITE_API_BASE_URL: value })).toThrow();
    },
  );
});
