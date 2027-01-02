import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

describe('Markdown', () => {
  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<iframe src="https://evil.example"></iframe>',
    '[click](javascript:alert(1))',
    '[click](JaVaScRiPt:alert(1))',
    '![x](javascript:alert(1))',
  ])('neutralises %s', (source) => {
    const { container } = render(<Markdown>{source}</Markdown>);
    expect(container.querySelector('script, iframe, [onerror]')).toBeNull();
    expect(container.innerHTML.toLowerCase()).not.toContain('javascript:');
  });

  it('renders GitHub-flavoured tables and safe links', () => {
    const { container } = render(
      <Markdown>{'| a |\n|---|\n| b |\n\n[x](https://example.com)'}</Markdown>,
    );
    expect(container.querySelector('table')).not.toBeNull();
    expect(container.querySelector('a')?.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
