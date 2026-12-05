import { isAdminRole, type WorkspaceRole } from '@whiteboard/core';
import { Button, cn } from '@whiteboard/ui';
import { NavLink, Outlet } from 'react-router';

import { useAuth } from '../auth/AuthProvider';
import { ConnectionBanner } from '../components/ConnectionBanner';
import { NotificationBell } from '../components/NotificationBell';
import { UpdateBanner } from '../components/UpdateBanner';
import { useDesktopNotifications } from '../lib/desktopNotifications';
import { useLiveEvents } from '../lib/events';

/** Our own line icons (20 px, stroke only). */
const ICON_PATHS = {
  home: 'M3 9.5 10 4l7 5.5V16H3z',
  tasks: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm-3-7 2 2 4-4',
  projects: 'M3 5h5l2 2h7v9H3z',
  search: 'M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm5-1 3.5 3.5',
  review: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zm8-2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  members: 'M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 17c.8-3 3-4.5 6-4.5s5.2 1.5 6 4.5',
  settings: 'M4 6h12M4 10h12M4 14h12',
} as const;

function Icon({ name }: { name: keyof typeof ICON_PATHS }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="size-5 shrink-0 fill-none stroke-current"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** `who`: everyone, staff (not freelancers, who never manage a project) or admins. */
const NAV = [
  { to: '/', label: 'Home', icon: 'home', end: true, who: 'all' },
  { to: '/my-tasks', label: 'My tasks', icon: 'tasks', end: false, who: 'all' },
  { to: '/projects', label: 'Projects', icon: 'projects', end: false, who: 'all' },
  { to: '/search', label: 'Search', icon: 'search', end: false, who: 'all' },
  { to: '/review-queue', label: 'Review queue', icon: 'review', end: false, who: 'staff' },
  { to: '/members', label: 'Members', icon: 'members', end: false, who: 'admin' },
  { to: '/settings', label: 'Settings', icon: 'settings', end: false, who: 'all' },
] as const;

const canSee = (who: (typeof NAV)[number]['who'], role: WorkspaceRole | undefined) =>
  who === 'all' || (who === 'staff' ? role !== 'guest' : isAdminRole(role));

/**
 * App chrome, Milanote-style: a slim top bar (name, bell, account) and a left rail with icon and
 * label. On narrow windows the rail keeps only the icons; each link keeps its label for screen
 * readers.
 */
export function AppLayout() {
  const { user, signOut } = useAuth();
  const live = useLiveEvents(!!user);
  useDesktopNotifications(user?.id);
  return (
    <div className="flex min-h-screen flex-col">
      <ConnectionBanner status={live} />
      <UpdateBanner />
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className="size-3.5 rounded-sm bg-accent" />
          Whiteboard
        </span>
        <div className="ml-auto flex items-center gap-3">
          <NotificationBell />
          <span className="hidden text-sm text-muted sm:inline">{user?.name}</span>
          <Button variant="secondary" className="h-8" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label="Main"
          className="flex w-14 shrink-0 flex-col gap-1 border-r border-line bg-surface p-2 md:w-48"
        >
          {NAV.filter((item) => canSee(item.who, user?.role)).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              aria-label={item.label}
              title={item.label}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-center gap-3 rounded-md px-2 py-2 text-sm md:justify-start',
                  isActive ? 'bg-surface-2 font-medium text-text' : 'text-muted hover:text-text',
                )
              }
            >
              <Icon name={item.icon} />
              <span className="hidden md:inline">{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <main className="min-w-0 flex-1 overflow-auto">
          <div className="mx-auto max-w-6xl p-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
