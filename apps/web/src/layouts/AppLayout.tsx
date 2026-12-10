import { isAdminRole, type WorkspaceRole } from '@whiteboard/core';
import { cn } from '@whiteboard/ui';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useMatches } from 'react-router';

import { useAuth } from '../auth/AuthProvider';
import { ConnectionBanner } from '../components/ConnectionBanner';
import { Icon, type IconName } from '../components/Icon';
import { NotificationBell } from '../components/NotificationBell';
import { UpdateBanner } from '../components/UpdateBanner';
import { useDesktopNotifications } from '../lib/desktopNotifications';
import { useLiveEvents } from '../lib/events';
import { TopBarSlots } from './TopBarTrail';

/** `who`: everyone, staff (not freelancers, who never manage a project) or admins. */
const NAV = [
  { to: '/my-tasks', label: 'My tasks', icon: 'tasks', who: 'all' },
  { to: '/review-queue', label: 'Review queue', icon: 'review', who: 'staff' },
  { to: '/projects', label: 'Projects', icon: 'projects', who: 'all' },
  { to: '/members', label: 'Members', icon: 'members', who: 'admin' },
  { to: '/search', label: 'Search', icon: 'search', who: 'all' },
] as const;

const canSee = (who: (typeof NAV)[number]['who'], role: WorkspaceRole | undefined) =>
  who === 'all' || (who === 'staff' ? role !== 'guest' : isAdminRole(role));

/** A top-bar icon that leads to a page; the name is its tooltip and what screen readers say. */
function BarLink({ to, label, icon }: { to: string; label: string; icon: IconName }) {
  return (
    <NavLink
      to={to}
      aria-label={label}
      title={label}
      className={({ isActive }) =>
        cn(
          'flex size-8 items-center justify-center rounded-md hover:bg-surface-2 hover:text-text',
          isActive ? 'text-text' : 'text-faint',
        )
      }
    >
      <Icon name={icon} />
    </NavLink>
  );
}

/** The person's initial in a circle; opens their name and Sign out. */
function AccountMenu() {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label="Account"
        aria-expanded={open}
        title={user?.name}
        onClick={() => setOpen(!open)}
        className="flex size-7 items-center justify-center rounded-full bg-text text-[10.8px] font-semibold text-surface"
      >
        {user?.name.slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-56 rounded-[10.8px] bg-surface p-1.5 shadow-menu">
          <p className="px-2 py-1 font-medium">{user?.name}</p>
          <p className="truncate px-2 pb-1.5 text-faint">{user?.email}</p>
          <div className="border-t border-black/10 pt-1">
            <Link
              to="/settings"
              onClick={() => setOpen(false)}
              className="block rounded-[5.4px] px-2 py-1 font-medium text-muted hover:bg-surface-2"
            >
              Settings
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="block w-full rounded-[5.4px] px-2 py-1 text-left font-medium text-muted hover:bg-surface-2"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * App chrome, as in Milanote: no side menu, a 44 px white top bar with "Home" and the open
 * page's trail on the left and icons on the right; a board adds its title row under it, inside
 * the same white header and shadow (85 px together). Boards and Home fill the rest of the window
 * (`handle: { fullBleed: true }` on their route); other pages sit in a centred column.
 */
export function AppLayout() {
  const { user } = useAuth();
  const live = useLiveEvents(!!user);
  useDesktopNotifications(user?.id);
  const [trail, setTrail] = useState<HTMLElement | null>(null);
  const [row, setRow] = useState<HTMLElement | null>(null);
  const fullBleed = useMatches().some((m) => (m.handle as { fullBleed?: boolean })?.fullBleed);
  return (
    <TopBarSlots.Provider value={{ trail, row }}>
      <div className="flex h-screen flex-col">
        <ConnectionBanner status={live} />
        <UpdateBanner />
        <header className="relative z-30 shrink-0 bg-surface shadow-bar">
          <div className="flex h-11 items-center gap-3 px-4">
            <nav
              aria-label="Trail"
              className="flex min-w-0 items-center gap-2 text-[10.8px] font-semibold"
            >
              <NavLink to="/" end aria-label="Home" className="flex shrink-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className="flex size-[18px] items-center justify-center rounded-full bg-text text-[10px] font-bold text-surface"
                >
                  W
                </span>
                <span>Home</span>
              </NavLink>
              <span ref={setTrail} className="flex min-w-0 items-center gap-2" />
            </nav>
            <div className="ml-auto flex items-center gap-1">
              {NAV.filter((item) => canSee(item.who, user?.role)).map((item) => (
                <BarLink key={item.to} to={item.to} label={item.label} icon={item.icon} />
              ))}
              <NotificationBell />
              <BarLink to="/settings" label="Settings" icon="settings" />
              <span aria-hidden="true" className="mx-1 h-5 w-px bg-line" />
              <AccountMenu />
            </div>
          </div>
          <div ref={setRow} />
        </header>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
          {fullBleed ? (
            <Outlet />
          ) : (
            <div className="mx-auto w-full max-w-6xl p-6">
              <Outlet />
            </div>
          )}
        </main>
      </div>
    </TopBarSlots.Provider>
  );
}
