import { describe, expect, it } from 'vitest';
import { createSecretBox } from './secret-box';

const box = createSecretBox('k'.repeat(32));

describe('secret box', () => {
  it('returns what was sealed, and never seals the same way twice', () => {
    const first = box.seal('whsec_value');
    expect(first).not.toContain('whsec_value');
    expect(box.seal('whsec_value')).not.toBe(first);
    expect(box.open(first)).toBe('whsec_value');
  });

  it('rejects another key, altered data and a shortened tag', () => {
    const sealed = box.seal('whsec_value');
    const [version, iv, tag = '', data = ''] = sealed.split('.');
    const altered = (data.startsWith('A') ? 'B' : 'A') + data.slice(1);

    expect(() => createSecretBox('x'.repeat(32)).open(sealed)).toThrow();
    expect(() => box.open([version, iv, tag, altered].join('.'))).toThrow();
    expect(() => box.open([version, iv, tag.slice(0, 6), data].join('.'))).toThrow();
    expect(() => box.open('plain text')).toThrow(/format/);
  });
});
