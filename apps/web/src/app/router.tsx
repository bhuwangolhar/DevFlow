import { Navigate, type RouteObject } from 'react-router';
import { JobsPage } from '@/features/admin/pages/JobsPage';
import { BoardPage } from '@/features/board/pages/BoardPage';
import { ActivityPage } from '@/features/events/pages/ActivityPage';
import { TokensPage } from '@/features/tokens/pages/TokensPage';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { StatusPage } from '@/features/health/pages/StatusPage';
import { IssueDetailPage } from '@/features/issues/pages/IssueDetailPage';
import { IssueListPage } from '@/features/issues/pages/IssueListPage';
import { NewIssuePage } from '@/features/issues/pages/NewIssuePage';
import { ProjectLayout } from '@/features/projects/pages/ProjectLayout';
import { ProjectsPage } from '@/features/projects/pages/ProjectsPage';
import { ConversationTab } from '@/features/pulls/pages/ConversationTab';
import { FilesTab } from '@/features/pulls/pages/FilesTab';
import { NewPullPage } from '@/features/pulls/pages/NewPullPage';
import { PullLayout } from '@/features/pulls/pages/PullLayout';
import { PullListPage } from '@/features/pulls/pages/PullListPage';
import { SettingsPage } from '@/features/settings/pages/SettingsPage';
import { ProtectedLayout } from './layouts/ProtectedLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { NotFoundPage } from './NotFoundPage';
import { RouteErrorPage } from './RouteErrorPage';

export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <LoginPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'status', element: <StatusPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: 'app',
    element: <ProtectedLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <Navigate to="/app/projects" replace /> },
      { path: 'projects', element: <ProjectsPage /> },
      { path: 'tokens', element: <TokensPage /> },
      { path: 'admin/jobs', element: <JobsPage /> },
      {
        path: 'projects/:projectId',
        element: <ProjectLayout />,
        children: [
          { index: true, element: <Navigate to="activity" replace /> },
          { path: 'activity', element: <ActivityPage /> },
          { path: 'board', element: <BoardPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'issues', element: <IssueListPage /> },
          { path: 'issues/new', element: <NewIssuePage /> },
          { path: 'issues/:number', element: <IssueDetailPage /> },
          { path: 'pulls', element: <PullListPage /> },
          { path: 'pulls/new', element: <NewPullPage /> },
          {
            path: 'pulls/:number',
            element: <PullLayout />,
            children: [
              { index: true, element: <ConversationTab /> },
              { path: 'files', element: <FilesTab /> },
            ],
          },
        ],
      },
    ],
  },
];
