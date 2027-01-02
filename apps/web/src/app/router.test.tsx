import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from '@/test/fake-api';
import { AppProviders } from './AppProviders';
import { routes } from './router';

// No server in jsdom: a socket that never connects.
vi.mock('socket.io-client', () => ({
  io: () => ({ on: () => undefined, emit: () => undefined, close: () => undefined }),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-26T10:00:00.000Z';
const user = {
  id: ID,
  login: 'demo-maintainer',
  displayName: 'Meera',
  avatarUrl: null,
  email: null,
  isDemo: true,
};
const project = {
  id: ID,
  slug: 'sandbox',
  name: 'Sandbox',
  description: '',
  defaultBranch: 'main',
  repoUrl: null,
  role: 'maintainer',
  createdAt: NOW,
  updatedAt: NOW,
};
const issue = {
  id: ID,
  number: 1,
  title: 'Login button broken',
  body: 'Some **bold** text',
  priority: 'medium',
  state: { id: ID, name: 'To do', category: 'todo' },
  labels: [],
  assignee: null,
  reporter: { id: ID, login: 'demo-maintainer', displayName: 'Meera', avatarUrl: null },
  boardRank: 'a0',
  closedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
};
const unauthorized = { error: { code: 'UNAUTHORIZED', message: 'Sign in' } };
const session = [200, { accessToken: 't', user }] as [number, unknown];
const base = `/v1/projects/${ID}`;
const signedIn: Record<string, [number, unknown]> = {
  'POST /v1/auth/refresh': session,
  [`GET ${base}`]: [200, project],
  [`GET ${base}/states`]: [200, { items: [] }],
  [`GET ${base}/labels`]: [200, { items: [] }],
  [`GET ${base}/members`]: [200, { items: [] }],
  [`GET ${base}/issues`]: [200, { items: [issue], nextCursor: null }],
};

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

describe('session', () => {
  it('redirects a signed-out visitor to sign-in, then signs in as demo', async () => {
    fakeApi({
      'POST /v1/auth/refresh': [401, unauthorized],
      'POST /v1/auth/demo': session,
      'GET /v1/projects': [200, { items: [project] }],
    });
    const router = renderAt('/app/projects');

    fireEvent.click(await screen.findByRole('button', { name: 'Continue as demo user' }));

    expect(await screen.findByRole('link', { name: 'Sandbox' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/app/projects');
  });

  it('explains a failed GitHub sign-in', async () => {
    fakeApi({ 'POST /v1/auth/refresh': [401, unauthorized] });
    renderAt('/login?error=access_denied');
    expect(await screen.findByText('GitHub sign-in was cancelled.')).toBeTruthy();
  });
});

describe('issues', () => {
  it('lists issues and searches through the URL', async () => {
    const calls = fakeApi({
      ...signedIn,
      [`GET ${base}/issues?q=nothing`]: [200, { items: [], nextCursor: null }],
    });
    renderAt(`${'/app/projects/'}${ID}/issues`);
    expect(await screen.findByRole('link', { name: 'Login button broken' })).toBeTruthy();

    fireEvent.change(screen.getByRole('textbox', { name: 'Search issues' }), {
      target: { value: 'nothing' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText('No issues match these filters.')).toBeTruthy();
    expect(calls.some((call) => call.key.endsWith('/issues?q=nothing'))).toBe(true);
  });

  it('validates the title before sending anything', async () => {
    const calls = fakeApi(signedIn);
    renderAt(`/app/projects/${ID}/issues/new`);

    fireEvent.click(await screen.findByRole('button', { name: 'Create issue' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(calls.some((call) => call.key === `POST ${base}/issues`)).toBe(false);
  });

  it('is read-only for a viewer', async () => {
    fakeApi({
      ...signedIn,
      [`GET ${base}`]: [200, { ...project, role: 'viewer' }],
      [`GET ${base}/issues/1`]: [200, issue],
      [`GET ${base}/issues/1/comments`]: [200, { items: [], nextCursor: null }],
    });
    renderAt(`/app/projects/${ID}/issues/1`);

    const state = await screen.findByRole<HTMLSelectElement>('combobox', { name: 'State' });
    expect(state.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
  });
});

describe('routing', () => {
  it('shows a not-found page for unknown paths', async () => {
    fakeApi({ 'POST /v1/auth/refresh': [401, unauthorized] });
    renderAt('/nope');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });
});
