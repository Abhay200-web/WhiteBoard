import { Navigate, type RouteObject } from 'react-router';

import { PublicOnly, RequireAdmin, RequireAuth } from './auth/guards';
import { DesktopGate } from './components/DesktopGate';
import { AppLayout } from './layouts/AppLayout';
import { SettingsLayout } from './layouts/SettingsLayout';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { ConnectPage } from './pages/ConnectPage';
import { JoinPage } from './pages/JoinPage';
import { LoginPage } from './pages/LoginPage';
import { MembersPage } from './pages/members/MembersPage';
import { TaskInbox } from './pages/my-tasks/TaskInbox';
import { HomePage } from './pages/home/HomePage';
import { NotFoundPage } from './pages/misc';
import { ComparePage } from './pages/compare/ComparePage';
import { ReviewPage } from './pages/review/ReviewPage';
import { NewProjectPage } from './pages/projects/NewProjectPage';
import { ProjectPage } from './pages/projects/ProjectPage';
import { ProjectsPage } from './pages/projects/ProjectsPage';
import { BoardRoute, ProjectCanvasRoute } from './pages/boards/BoardPage';
import { DocumentRoute } from './pages/boards/DocumentPage';
import { ProjectDashboardPage } from './pages/projects/dashboard/ProjectDashboardPage';
import { SearchPage } from './pages/search/SearchPage';
import { HostSection } from './pages/settings/HostSection';
import { NotificationsSection } from './pages/settings/NotificationsSection';
import { AccountSection, ConnectionSection } from './pages/settings/sections';
import { SetupPage } from './pages/SetupPage';

/** Pages that fill the window under the top bar (Home and boards), as in Milanote. */
const FULL = { fullBleed: true };

const pages: RouteObject[] = [
  { element: <PublicOnly page="setup" />, children: [{ path: '/setup', element: <SetupPage /> }] },
  { element: <PublicOnly page="login" />, children: [{ path: '/login', element: <LoginPage /> }] },
  { element: <PublicOnly page="join" />, children: [{ path: '/join', element: <JoinPage /> }] },
  { path: '/connect', element: <ConnectPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/change-password', element: <ChangePasswordPage /> },
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <HomePage />, handle: FULL },
          { path: '/projects', element: <ProjectsPage /> },
          { path: '/projects/new', element: <NewProjectPage /> },
          { path: '/projects/:id', element: <ProjectPage /> },
          { path: '/projects/:id/canvas', element: <ProjectCanvasRoute />, handle: FULL },
          { path: '/projects/:id/dashboard', element: <ProjectDashboardPage /> },
          { path: '/boards/:boardId', element: <BoardRoute />, handle: FULL },
          { path: '/e/:boardId/:cardId', element: <DocumentRoute /> },
          { path: '/search', element: <SearchPage /> },
          {
            path: '/my-tasks',
            element: (
              <TaskInbox
                title="My tasks"
                path="/me/tasks"
                calendarPath="/me/tasks.ics"
                empty="Nothing is assigned to you right now."
                grouped
              />
            ),
          },
          {
            path: '/review-queue',
            element: (
              <TaskInbox
                title="Review queue"
                path="/me/review-queue"
                empty="Nothing is waiting for your review."
                grouped={false}
                reviewLinks
              />
            ),
          },
          { path: '/review/:taskId', element: <ReviewPage /> },
          { path: '/compare/:taskId/:deliverableId', element: <ComparePage /> },
          { element: <RequireAdmin />, children: [{ path: '/members', element: <MembersPage /> }] },
          {
            path: '/settings',
            element: <SettingsLayout />,
            children: [
              { index: true, element: <Navigate to="account" replace /> },
              { path: 'account', element: <AccountSection /> },
              { path: 'notifications', element: <NotificationsSection /> },
              { path: 'connection', element: <ConnectionSection /> },
              { path: 'host', element: <HostSection /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];

export const routes: RouteObject[] = [{ element: <DesktopGate />, children: pages }];
