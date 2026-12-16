'use client';

import {
  AlarmClock,
  AtSign,
  CalendarClock,
  CalendarPlus,
  CalendarX2,
  CalendarSync,
  Bell,
  CalendarX,
  CircleCheck,
  FolderKanban,
  HardDrive,
  ListChecks,
  Megaphone,
  MessageSquareText,
  MessagesSquare,
  NotebookPen,
  RotateCcw,
  Send,
  TriangleAlert,
  Unlink,
} from 'lucide-react';
import type { NotificationType, NotificationView } from '@inteflow/shared';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';

const ICONS: Record<NotificationType, typeof Bell> = {
  TASK_ASSIGNED: ListChecks,
  TASK_SUBMITTED: Send,
  TASK_APPROVED: CircleCheck,
  TASK_CHANGES_REQUESTED: TriangleAlert,
  TASK_REOPENED: RotateCcw,
  TASK_COMMENTED: MessageSquareText,
  PROJECT_MEMBER_ADDED: FolderKanban,
  ANNOUNCEMENT_PUBLISHED: Megaphone,
  STORAGE_ALERT: HardDrive,
  TASK_DUE_SOON: AlarmClock,
  TASK_OVERDUE: CalendarX,
  TASK_UPDATE_POSTED: NotebookPen,
  MESSAGE_RECEIVED: MessagesSquare,
  MENTIONED: AtSign,
  MEETING_INVITED: CalendarPlus,
  MEETING_UPDATED: CalendarSync,
  MEETING_CANCELLED: CalendarX2,
  MEETING_REMINDER: CalendarClock,
  TASK_UNBLOCKED: Unlink,
};

/** One notification row (used in the bell and on the Notifications page). */
export function NotificationItem({
  notification,
  timezone,
  onOpen,
}: {
  notification: NotificationView;
  timezone?: string | null;
  onOpen: (notification: NotificationView) => void;
}) {
  const Icon = ICONS[notification.type] ?? Bell;
  const unread = notification.readAt === null;
  return (
    <button
      type="button"
      onClick={() => onOpen(notification)}
      className={cn(
        'flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-hover',
        unread && 'bg-royal-50/60',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
          unread ? 'bg-royal-100 text-royal-700' : 'bg-muted text-fg-subtle',
        )}
        aria-hidden="true"
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block text-sm',
            unread ? 'font-medium text-fg' : 'text-fg-muted',
          )}
        >
          {notification.title}
        </span>
        <span className="mt-0.5 block text-xs text-fg-subtle">
          {formatDateTime(notification.createdAt, timezone)}
        </span>
      </span>
      {unread && (
        <span className="mt-2 size-2 shrink-0 rounded-full bg-primary">
          <span className="sr-only">Unread</span>
        </span>
      )}
    </button>
  );
}
