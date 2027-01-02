import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createQueryClient } from '@/app/query-client';
import { fakeApi } from '@/test/fake-api';
import { JobsPage } from './pages/JobsPage';

const NOW = '2026-12-30T10:00:00.000Z';
const job = (id: string, status: string, type: string) => ({
  id,
  type,
  status,
  payload: { issueId: 'x' },
  attempts: 5,
  maxAttempts: 5,
  lastError: status === 'dead' ? 'Error: boom' : null,
  runAt: NOW,
  createdAt: NOW,
  finishedAt: NOW,
});

describe('JobsPage', () => {
  it('offers a retry only for jobs that stopped unsuccessfully', async () => {
    fakeApi({
      'GET /v1/admin/jobs': [
        200,
        {
          items: [
            job('11111111-1111-4111-8111-111111111111', 'dead', 'issue.embed'),
            job('22222222-2222-4222-8222-222222222222', 'succeeded', 'webhook.deliver'),
          ],
          nextCursor: null,
          counts: { queued: 0, running: 0, succeeded: 1, failed: 0, dead: 1 },
        },
      ],
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <JobsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Error: boom')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry issue.embed' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry webhook.deliver' })).toBeNull();
    expect(screen.getByRole('option', { name: 'dead (1)' })).toBeTruthy();
  });
});
