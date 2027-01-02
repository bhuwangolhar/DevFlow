import type { Pull } from '@devflow/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createQueryClient } from '@/app/query-client';
import { fakeApi } from '@/test/fake-api';
import { AiSummaryCard } from './components/AiSummaryCard';

const ID = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-29T10:00:00.000Z';

describe('AiSummaryCard', () => {
  it('labels the text, marks it stale and renders model output as plain text', async () => {
    fakeApi({
      [`GET /v1/projects/${ID}/pulls/1/ai-summary`]: [
        200,
        {
          status: 'failed',
          error: 'The model gave an unusable answer',
          summary: {
            result: {
              summary: '<img src=x onerror=alert(1)> [click](javascript:alert(1))',
              changeType: 'fix',
              riskLevel: 'high',
              riskNotes: ['Touches login'],
              suggestedTests: [],
            },
            headSha: 'b'.repeat(40),
            isStale: true,
            provider: 'mock',
            model: 'mock-1',
            omittedFiles: 2,
            generatedAt: NOW,
          },
        },
      ],
    });
    const pull = { number: 1, status: 'open' } as Pull;
    const router = createMemoryRouter(
      [{ path: '/:projectId', element: <AiSummaryCard pull={pull} /> }],
      { initialEntries: [`/${ID}`] },
    );
    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Out of date/)).toBeTruthy();
    expect(screen.getByText('AI-generated — may be wrong')).toBeTruthy();
    expect(screen.getByText(/onerror=alert/)).toBeTruthy();
    expect(container.querySelector('img, a')).toBeNull();
    expect(screen.getByText(/Files not read in full: 2/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('unusable');
  });
});
