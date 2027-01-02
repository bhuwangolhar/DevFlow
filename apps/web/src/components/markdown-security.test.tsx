import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

const PAYLOADS = [
  '<script>window.pwned = true</script>',
  '<img src=x onerror="window.pwned = true">',
  '<svg onload="window.pwned = true"></svg>',
  '<iframe src="javascript:window.pwned=true"></iframe>',
  '<a href="javascript:window.pwned=true">click</a>',
  '<div style="background:url(javascript:1)">x</div>',
  '<form action="https://evil.example"><input name="password"></form>',
  '[click](javascript:window.pwned=true)',
  '[click](JaVaScRiPt:alert(1))',
  '[click](&#106;avascript:alert(1))',
  '[click](data:text/html;base64,PHNjcmlwdD4=)',
  '[click](vbscript:msgbox)',
  '![x](javascript:alert(1))',
  '<javascript:alert(1)>',
  '[ref]: javascript:alert(1)\n\n[click][ref]',
  '| a |\n|---|\n| <img src=x onerror=alert(1)> |',
  '[@owner](javascript:alert(1)) #1 @owner',
];

const DANGEROUS_ELEMENTS = 'script, iframe, svg, object, embed, form, style';

describe('Markdown with hostile input', () => {
  it.each(PAYLOADS)('neutralises %j', (payload) => {
    const router = createMemoryRouter([
      {
        path: '/',
        element: (
          <Markdown autolinks={{ projectId: 'p', members: new Set(['owner']) }}>{payload}</Markdown>
        ),
      },
    ]);
    const { container } = render(<RouterProvider router={router} />);

    expect(container.querySelector(DANGEROUS_ELEMENTS)).toBeNull();
    for (const element of container.querySelectorAll('*')) {
      for (const { name, value } of element.attributes) {
        expect(name.startsWith('on'), name).toBe(false);
        if (name === 'href' || name === 'src') {
          expect(value).not.toMatch(/^\s*(javascript|data|vbscript):/i);
        }
      }
    }
  });
});
