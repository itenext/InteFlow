'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { useUnreadCounts } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';
import { AnnouncementsManager } from './announcements';
import { Messages } from './messages';

/** Messages for everyone; the Admin also writes announcements here. */
export function Communication() {
  const { user } = useAuth();
  const { counts } = useUnreadCounts();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const isAdmin = user?.role === 'ADMIN';
  const tab =
    isAdmin && params.get('tab') === 'announcements'
      ? 'announcements'
      : 'messages';

  const tabs = [
    { id: 'messages', label: 'Messages', badge: counts.messages },
    ...(isAdmin
      ? [{ id: 'announcements', label: 'Announcements', badge: 0 }]
      : []),
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">
          Communication
        </h1>
        <p className="mt-1 text-sm text-fg-subtle">
          {isAdmin
            ? 'Message the team and publish announcements.'
            : 'Direct messages and your project conversations.'}
        </p>
      </div>
      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Communication"
          className="flex gap-1 border-b border-border"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() =>
                router.replace(
                  t.id === 'messages' ? pathname : `${pathname}?tab=${t.id}`,
                  {
                    scroll: false,
                  },
                )
              }
              className={cn(
                '-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium',
                tab === t.id
                  ? 'border-royal-600 text-royal-700'
                  : 'border-transparent text-fg-subtle hover:text-fg',
              )}
            >
              {t.label}
              {t.badge > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-white">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {tab === 'messages' ? <Messages /> : <AnnouncementsManager />}
    </div>
  );
}
