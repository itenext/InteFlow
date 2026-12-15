'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BellOff } from 'lucide-react';
import {
  NOTIFICATION_RETENTION_DAYS,
  notificationHref,
  type NotificationView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import { useRealtimeEvent, useUnreadCounts } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/collaboration.api';
import { NotificationItem } from './notification-item';
import { EmptyState } from '@/components/ui/empty-state';

const PAGE_SIZE = 20;

export function NotificationsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { counts, refreshCounts } = useUnreadCounts();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.listNotifications({
        unread: unreadOnly,
        page,
        pageSize: PAGE_SIZE,
      });
      setItems(res.data);
      setTotalPages(Math.max(res.meta?.totalPages ?? 1, 1));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [unreadOnly, page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  useRealtimeEvent('notification:new', () => {
    if (page === 1) void load();
  });
  useRealtimeEvent('resync', () => void load());

  async function open(n: NotificationView) {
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-fg-subtle">
            Task, project and announcement updates for you. Kept for{' '}
            {NOTIFICATION_RETENTION_DAYS} days.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={markAll}
          disabled={counts.notifications === 0}
        >
          Mark all as read
        </Button>
      </div>

      <div role="tablist" aria-label="Filter" className="flex gap-2">
        {[
          { value: false, label: 'All' },
          { value: true, label: `Unread (${counts.notifications})` },
        ].map((f) => (
          <button
            key={String(f.value)}
            type="button"
            role="tab"
            aria-selected={unreadOnly === f.value}
            onClick={() => {
              setUnreadOnly(f.value);
              setPage(1);
            }}
            className={cn(
              'rounded-full px-3 py-1.5 text-sm font-medium',
              unreadOnly === f.value
                ? 'bg-inverse text-inverse-fg'
                : 'bg-panel text-fg-muted ring-1 ring-inset ring-border hover:bg-hover',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      <Card className="divide-y divide-border overflow-hidden">
        {items === null && !error && (
          <p className="px-4 py-10 text-center text-sm text-fg-subtle">
            Loading…
          </p>
        )}
        {items?.length === 0 && (
          <EmptyState
            icon={BellOff}
            title={unreadOnly ? "You're all caught up" : 'No notifications yet'}
            description="Task updates, reviews, messages and reminders appear here."
          />
        )}
        {items?.map((n) => (
          <NotificationItem
            key={n.id}
            notification={n}
            timezone={user?.timezone}
            onOpen={open}
          />
        ))}
      </Card>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-fg-subtle">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
