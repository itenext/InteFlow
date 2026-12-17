'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import type { PublicUser } from '@inteflow/shared';
import { navigationFor } from '@/config/navigation';
import { NotificationBell } from '@/components/features/collaboration/notification-bell';
import { GlobalSearch } from '@/components/features/search/global-search';
import { RealtimeProvider } from '@/contexts/realtime-context';
import { Brand } from './brand';
import { SidebarNav } from './sidebar-nav';
import { ThemeToggle } from './theme-toggle';
import { UserMenu } from './user-menu';

interface AppShellProps {
  user: PublicUser;
  children: React.ReactNode;
}

/**
 * Responsive application frame: a fixed sidebar on desktop, a slide-in
 * drawer on mobile and tablet, and a compact top bar.
 */
export function AppShell({ user, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const items = navigationFor(user.role);
  const pathname = usePathname();
  const current = items.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );

  // Links close the drawer through onNavigate; Escape closes it too.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="flex h-14 shrink-0 items-center px-4">
        <Brand compact />
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4 pt-3">
        <p className="px-2.5 pb-1.5 text-xs font-medium text-fg-subtle">
          Workspace
        </p>
        <SidebarNav items={items} onNavigate={() => setDrawerOpen(false)} />
      </div>
      <p className="px-4 py-3 text-[11px] leading-snug text-fg-subtle">
        One Team. Every Project. Complete Workflow.
      </p>
    </div>
  );

  return (
    <RealtimeProvider>
      <div className="min-h-screen bg-sidebar lg:pl-60">
        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">
          {sidebar}
        </aside>

        {/* Mobile / tablet drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-black/40"
              onClick={() => setDrawerOpen(false)}
            />
            <aside
              id="mobile-nav"
              className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl"
            >
              {sidebar}
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setDrawerOpen(false)}
                className="absolute right-3 top-3.5 rounded-md p-1.5 text-fg-muted hover:bg-hover"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </aside>
          </div>
        )}

        {/* Content panel: inset from the sidebar on large screens. */}
        <div className="min-h-screen bg-surface lg:my-2 lg:mr-2 lg:min-h-[calc(100vh-1rem)] lg:rounded-xl lg:border lg:border-border lg:shadow-[var(--shadow-card)]">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-md sm:px-6 lg:top-2 lg:rounded-t-xl lg:px-8">
            <button
              type="button"
              aria-label="Open menu"
              aria-controls="mobile-nav"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="-ml-1 rounded-md p-1.5 text-fg hover:bg-hover lg:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            <Brand compact className="lg:hidden" />
            {current && (
              <p className="hidden items-center gap-2 text-sm font-medium text-fg lg:flex">
                <current.icon
                  className="size-4 text-fg-subtle"
                  aria-hidden="true"
                />
                {current.label}
              </p>
            )}
            <div className="ml-auto flex items-center gap-1">
              <GlobalSearch />
              <ThemeToggle />
              <NotificationBell />
              <UserMenu user={user} />
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </main>
        </div>
      </div>
    </RealtimeProvider>
  );
}
