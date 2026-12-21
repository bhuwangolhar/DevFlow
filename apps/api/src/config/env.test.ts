import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from './env';

describe('parseEnv', () => {
  it('applies defaults when nothing is set', () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      CORS_ORIGINS: ['http://localhost:5173'],
      TRUST_PROXY: 0,
    });
  });

  it('parses a comma-separated origin list and trims whitespace', () => {
    const env = parseEnv({ CORS_ORIGINS: 'https://a.example.com, https://b.example.com ' });
    expect(env.CORS_ORIGINS).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('coerces numeric variables', () => {
    const env = parseEnv({ PORT: '8080', TRUST_PROXY: '2' });
    expect(env.PORT).toBe(8080);
    expect(env.TRUST_PROXY).toBe(2);
  });

  it('fails fast with a message naming the invalid variable', () => {
    expect(() => parseEnv({ PORT: 'abc' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects a CORS origin that is not a URL', () => {
    expect(() => parseEnv({ CORS_ORIGINS: 'not a url' })).toThrow(/CORS_ORIGINS/);
  });

  it('reports every invalid variable in one error', () => {
    expect(() => parseEnv({ PORT: '0', LOG_LEVEL: 'loud' })).toThrow(/PORT[\s\S]*LOG_LEVEL/);
  });
});
