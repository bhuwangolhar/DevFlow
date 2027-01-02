import type { PullFile } from '@devflow/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DiffFileView } from './components/DiffFileView';

const file: PullFile = {
  id: '11111111-1111-4111-8111-111111111111',
  path: 'src/a.ts',
  oldPath: null,
  changeType: 'modified',
  isBinary: false,
  isTruncated: false,
  additions: 1,
  deletions: 1,
  patch: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -7,2 +7,2 @@\n keep\n-<script>old</script>\n+new',
};

const rows = () =>
  screen.getAllByRole('row').map((row) => [...row.children].map((cell) => cell.textContent));

describe('DiffFileView', () => {
  it('shows old and new line numbers with signs, and escapes the content', () => {
    const { container } = render(<DiffFileView file={file} />);
    expect(rows().slice(2)).toEqual([
      ['7', '7', '  keep'],
      ['8', '', '− <script>old</script>'],
      ['', '8', '+ new'],
    ]);
    expect(container.querySelector('script')).toBeNull();
  });

  it('collapses and expands', () => {
    render(<DiffFileView file={file} />);
    const toggle = screen.getByRole('button', { name: /src\/a\.ts/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('starts a long file collapsed', () => {
    const patch = `--- a/x\n+++ b/x\n@@ -0,0 +1,600 @@\n${'+x\n'.repeat(600).trimEnd()}`;
    render(<DiffFileView file={{ ...file, patch }} />);
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('false');
  });

  it('explains binary, renamed and truncated files', () => {
    render(
      <DiffFileView
        file={{
          ...file,
          oldPath: 'old.png',
          path: 'new.png',
          isBinary: true,
          isTruncated: true,
          patch: 'diff --git a/old.png b/new.png',
        }}
      />,
    );
    expect(screen.getByText('Binary file not shown.')).toBeTruthy();
    expect(screen.getByText('old.png → new.png')).toBeTruthy();
    expect(screen.getByRole('note')).toBeTruthy();
  });
});
