import { splitAutolinks } from '@devflow/shared';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Markdown } from '@/components/Markdown';

const found = (text: string) =>
  splitAutolinks(text)
    .filter((segment) => segment.type !== 'text')
    .map((segment) => segment.value);

describe('splitAutolinks', () => {
  it.each([
    ['fixes #12.', ['#12']],
    ['(#3) and #4, @octo-cat!', ['#3', '#4', '@octo-cat']],
    ['ask @a1 about #1\n@b2', ['@a1', '#1', '@b2']],
  ])('finds them in %j', (text, expected) => {
    expect(found(text)).toEqual(expected);
  });

  it.each([
    'mail me@example.com',
    'see page.html#3 or /path/#4',
    'abc#5 and #6abc and #07 and #0',
    '&#39; and ##8',
    '@-bad @bad- @under_score @example.com',
    'version #1.5',
  ])('ignores %j', (text) => {
    expect(found(text)).toEqual([]);
  });

  it('keeps every character', () => {
    const text = 'a @b c #1 d';
    expect(
      splitAutolinks(text)
        .map((segment) => segment.value)
        .join(''),
    ).toBe(text);
  });
});

describe('Markdown autolinks', () => {
  const source =
    '#1 by @Meera and @stranger, `#2`, [#3](https://example.com)\n\n```\n#4 @Meera\n```';
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <Markdown autolinks={{ projectId: 'p', members: new Set(['meera']) }}>{source}</Markdown>
      ),
    },
  ]);

  it('links references and highlights members, but not inside code or links', () => {
    const { container } = render(<RouterProvider router={router} />);
    const links = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));

    expect(links).toEqual(['/app/projects/p/issues/1', 'https://example.com']);
    expect([...container.querySelectorAll('strong')].map((el) => el.textContent)).toEqual([
      '@Meera',
    ]);
  });
});
