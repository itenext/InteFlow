'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
import { notificationHref, type NotificationView } from '@inteflow/shared';
import { useAuth } from '@/contexts/auth-context';
import { useRealtimeEvent, useUnreadCounts } from '@/contexts/realtime-context';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/collaboration.api';
import { NotificationItem } from './notification-item';

/** The bell in the top bar: unread count and the latest notifications. */
export function NotificationBell() {
  const { user } = useAuth();
  const router = useRouter();
  const { counts, refreshCounts } = useUnreadCounts();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setItems((await api.listNotifications({ pageSize: 8 })).data);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useRealtimeEvent('notification:new', (n) => {
    // A message notification is refreshed in place: keep one row per id.
    setItems((list) =>
      list ? [n, ...list.filter((x) => x.id !== n.id)].slice(0, 8) : list,
    );
  });

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => void load(), 0);
    const onClick = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, load]);

  async function openItem(n: NotificationView) {
    setOpen(false);
    if (!n.readAt) {
      await api.markNotificationRead(n.id).catch(() => undefined);
      refreshCounts();
    }
    router.push(notificationHref(n, user?.role ?? 'MEMBER'));
  }

  async function markAll() {
    try {
      await api.markAllNotificationsRead();
      refreshCounts();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const unread = counts.notifications;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          unread ? `Notifications, ${unread} unread` : 'Notifications'
        }
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-lg p-2 text-fg hover:bg-hover"
      >
        <Bell className="size-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-40 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-border bg-panel shadow-[var(--shadow-pop)]"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <p className="text-sm font-semibold text-fg">Notifications</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="text-xs font-medium text-royal-700 hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-96 divide-y divide-border overflow-y-auto">
            {error && <p className="px-4 py-3 text-sm text-red-700">{error}</p>}
            {items === null && !error && (
              <p className="px-4 py-6 text-center text-sm text-fg-subtle">
                Loading…
              </p>
            )}
            {items?.length === 0 && (
              <p className="px-4 py-6 text-center text-sm text-fg-subtle">
                You&apos;re all caught up.
              </p>
            )}
            {items?.map((n) => (
              <NotificationItem
                key={n.id}
                notification={n}
                timezone={user?.timezone}
                onOpen={openItem}
              />
            ))}
          </div>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-border px-4 py-2.5 text-center text-sm font-medium text-royal-700 hover:bg-hover"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
