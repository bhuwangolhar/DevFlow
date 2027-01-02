import type { Pull } from '@devflow/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createQueryClient } from '@/app/query-client';
import { fakeApi } from '@/test/fake-api';
import { MergeBox } from './components/MergeBox';

const ID = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-26T10:00:00.000Z';
const user = { id: ID, login: 'a', displayName: 'A', avatarUrl: null };
const pull: Pull = {
  id: ID,
  number: 1,
  title: 'x',
  body: '',
  author: user,
  sourceBranch: 'x',
  targetBranch: 'main',
  headSha: 'a'.repeat(40),
  status: 'open',
  isDraft: false,
  stats: { files: 1, additions: 1, deletions: 0 },
  mergedAt: null,
  mergedBy: null,
  closedAt: null,
  createdAt: NOW,
};

describe('MergeBox', () => {
  it('shows why it cannot merge and disables the button', async () => {
    fakeApi({
      [`GET /v1/projects/${ID}`]: [
        200,
        {
          id: ID,
          slug: 's',
          name: 'S',
          description: '',
          defaultBranch: 'main',
          repoUrl: null,
          role: 'maintainer',
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      [`GET /v1/projects/${ID}/pulls/1/mergeability`]: [
        200,
        {
          mergeable: false,
          reasons: [{ code: 'CHECK_PENDING', message: 'Waiting for the required check "tests"' }],
        },
      ],
    });
    const router = createMemoryRouter(
      [{ path: '/:projectId', element: <MergeBox pull={pull} /> }],
      { initialEntries: [`/${ID}`] },
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Waiting for the required check/)).toBeTruthy();
    const button = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Merge pull request',
    });
    expect(button.disabled).toBe(true);
  });
});
