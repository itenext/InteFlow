'use client';

import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { PublicUser } from '@inteflow/shared';
import { navigationFor } from '@/config/navigation';
import { NotificationBell } from '@/components/features/collaboration/notification-bell';
import { RealtimeProvider } from '@/contexts/realtime-context';
import { Brand } from './brand';
import { SidebarNav } from './sidebar-nav';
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
    <div className="flex h-full flex-col bg-navy-900 px-3 py-4">
      <div className="px-2 pb-6">
        <Brand inverted />
      </div>
      <SidebarNav items={items} onNavigate={() => setDrawerOpen(false)} />
      <p className="mt-auto px-3 pt-6 text-[11px] leading-snug text-navy-300">
        One Team. Every Project. Complete Workflow.
      </p>
    </div>
  );

  return (
    <RealtimeProvider>
      <div className="min-h-screen lg:pl-64">
        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
          {sidebar}
        </aside>

        {/* Mobile / tablet drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-navy-950/50"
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
                className="absolute right-3 top-4 rounded-md p-1.5 text-navy-100 hover:bg-navy-800"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </aside>
          </div>
        )}

        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-white/90 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            aria-label="Open menu"
            aria-controls="mobile-nav"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            className="-ml-1 rounded-md p-1.5 text-navy-800 hover:bg-surface lg:hidden"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <Brand className="lg:hidden" />
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <UserMenu user={user} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </RealtimeProvider>
  );
}
