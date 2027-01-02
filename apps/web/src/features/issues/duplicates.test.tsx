import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PossibleDuplicates } from './components/PossibleDuplicates';

function renderList(items: Parameters<typeof PossibleDuplicates>[0]['items']) {
  const router = createMemoryRouter([
    { path: '/', element: <PossibleDuplicates projectId="p" items={items} newTab /> },
  ]);
  return render(<RouterProvider router={router} />);
}

describe('PossibleDuplicates', () => {
  it('links each match without leaving the form', () => {
    renderList([{ number: 4, title: 'Login fails', isClosed: true, similarity: 0.9 }]);
    const link = screen.getByRole('link', { name: '#4 Login fails' });
    expect(link.getAttribute('href')).toBe('/app/projects/p/issues/4');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(screen.getByText('(closed)')).toBeTruthy();
  });

  it('shows nothing when there are no matches', () => {
    const { container } = renderList([]);
    expect(container.textContent).toBe('');
  });
});
