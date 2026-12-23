import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/app/query-client';
import { StatusPage } from './StatusPage';

function renderWith(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <StatusPage />
    </QueryClientProvider>,
  );
}

describe('StatusPage', () => {
  it('shows loading, then the API health', async () => {
    renderWith(200, { status: 'ok', uptimeSeconds: 5 });
    expect(screen.getByRole('status').textContent).toContain('Checking');
    expect(await screen.findByText('ok')).toBeTruthy();
  });

  it('shows the error and a retry button', async () => {
    renderWith(500, { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    expect((await screen.findByRole('alert')).textContent).toContain('Internal server error');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('shows the waking state on a gateway error', async () => {
    renderWith(503, {});
    expect(await screen.findByText(/waking up/)).toBeTruthy();
  });

  it('shows the seed version from the typed metadata endpoint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              url.includes('/metadata/')
                ? { key: 'seed.version', value: '42' }
                : { status: 'ok', uptimeSeconds: 5 },
            ),
            { status: 200 },
          ),
        ),
      ),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <StatusPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('42')).toBeTruthy();
  });
});
