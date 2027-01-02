import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/app/query-client';
import { DeliveryLog } from './WebhooksSection';

const delivery = {
  id: '7b1f4c2e-9a3d-4f6b-8c21-5d0e7a9b4c13',
  eventId: 4,
  eventType: 'pr.merged',
  status: 'dead',
  attempts: 8,
  responseStatus: 500,
  responseSnippet: 'receiver broke',
  durationMs: 12,
  nextAttemptAt: null,
  createdAt: '2026-12-29T10:00:00.000Z',
};

describe('delivery log', () => {
  it('shows what was sent and how the receiver answered', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ items: [delivery], nextCursor: null }), { status: 200 }),
        ),
      ),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <DeliveryLog path="/v1/projects/p/webhooks/w" />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('pr.merged')).toBeTruthy();
    expect(screen.getByText('gave up, 8 attempts, HTTP 500, 12 ms')).toBeTruthy();
    expect(screen.getByText('receiver broke')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Redeliver pr.merged' })).toBeTruthy();
  });
});
