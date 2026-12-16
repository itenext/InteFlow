'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Video } from 'lucide-react';
import {
  MEETING_RESPONSE_LABELS,
  videoProvider,
  type MeetingSummary,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { useAuth } from '@/contexts/auth-context';
import { useRealtimeEvent } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';
import { avatarTone, initials } from '@/lib/format';
import { formatLongDay, formatTime, toZoned } from '@/lib/zoned-time';
import { errorMessage } from '@/services/api-client';
import * as meetingsApi from '@/services/meetings.api';
import { MeetingFormDialog } from './meeting-form';

type Range = 'upcoming' | 'past';

/** Your meetings (the Admin sees all), upcoming or past. */
export function MeetingsList() {
  const router = useRouter();
  const { user } = useAuth();
  const [range, setRange] = useState<Range>('upcoming');
  const [meetings, setMeetings] = useState<MeetingSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);

  const load = useCallback(async (which: Range) => {
    try {
      setMeetings(await meetingsApi.listMeetings({ range: which }));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(range), 0);
    return () => clearTimeout(timer);
  }, [load, range]);

  // Invitations, changes and cancellations arrive as notifications.
  useRealtimeEvent('notification:new', (n) => {
    if (n.entityType === 'MEETING') void load(range);
  });

  const groups = useMemo(() => {
    const byDay = new Map<string, MeetingSummary[]>();
    for (const m of meetings ?? []) {
      const day = toZoned(m.startsAt, user?.timezone).date;
      byDay.set(day, [...(byDay.get(day) ?? []), m]);
    }
    return [...byDay.entries()];
  }, [meetings, user?.timezone]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            Meetings
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            Schedule with a Meet, Zoom or Teams link, keep minutes and turn
            action items into tasks.
          </p>
        </div>
        <Button onClick={() => setScheduling(true)}>
          <CalendarPlus className="size-4" aria-hidden="true" />
          Schedule meeting
        </Button>
      </div>

      <div
        role="tablist"
        aria-label="Which meetings"
        className="inline-flex rounded-md border border-border bg-surface p-0.5"
      >
        {(['upcoming', 'past'] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={range === r}
            onClick={() => {
              setMeetings(null);
              setRange(r);
            }}
            className={cn(
              'rounded px-3 py-1 text-sm font-medium',
              range === r
                ? 'bg-panel text-fg shadow-sm'
                : 'text-fg-muted hover:text-fg',
            )}
          >
            {r === 'upcoming' ? 'Upcoming' : 'Past'}
          </button>
        ))}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {meetings === null && !error && (
        <p className="py-8 text-center text-sm text-fg-subtle">Loading…</p>
      )}
      {meetings?.length === 0 && (
        <Card>
          <EmptyState
            icon={Video}
            title={
              range === 'upcoming' ? 'No upcoming meetings' : 'No past meetings'
            }
            description={
              range === 'upcoming'
                ? 'Meetings you organize or are invited to show here.'
                : 'Meetings that have ended show here, with their minutes.'
            }
            action={
              range === 'upcoming' ? (
                <Button size="sm" onClick={() => setScheduling(true)}>
                  Schedule meeting
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      {groups.map(([day, list]) => (
        <section key={day} className="space-y-2">
          <h2 className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
            {formatLongDay(list[0]!.startsAt, user?.timezone)}
          </h2>
          <Card className="divide-y divide-border">
            {list.map((m) => (
              <MeetingRow key={m.id} meeting={m} past={range === 'past'} />
            ))}
          </Card>
        </section>
      ))}

      {scheduling && (
        <MeetingFormDialog
          open
          onClose={() => setScheduling(false)}
          onSaved={(saved) => {
            setScheduling(false);
            router.push(`/meetings/${saved.id}`);
          }}
        />
      )}
    </div>
  );
}

function MeetingRow({
  meeting: m,
  past,
}: {
  meeting: MeetingSummary;
  past: boolean;
}) {
  const { user } = useAuth();
  const people = [m.organizer, ...m.attendees.map((a) => a.user)];
  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
      <div className="w-36 shrink-0 text-sm tabular-nums text-fg-muted">
        {formatTime(m.startsAt, user?.timezone)} –{' '}
        {formatTime(m.endsAt, user?.timezone)}
      </div>
      <div className="min-w-0 flex-1">
        <Link
          href={`/meetings/${m.id}`}
          className={cn(
            'font-medium text-fg hover:underline',
            m.cancelled && 'text-fg-subtle line-through',
          )}
        >
          {m.title}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-subtle">
          {m.cancelled && (
            <span className="font-medium text-red-700">Cancelled</span>
          )}
          {m.project && (
            <span>
              {m.project.name} ({m.project.key})
            </span>
          )}
          <span>
            Organized by{' '}
            {m.organizer.id === user?.id ? 'you' : m.organizer.name}
          </span>
          {m.myResponse && !m.cancelled && (
            <span
              className={cn(
                m.myResponse === 'PENDING' && 'font-medium text-amber-700',
              )}
            >
              · {MEETING_RESPONSE_LABELS[m.myResponse]}
            </span>
          )}
          {past && m.actionItemCount > 0 && (
            <span>
              · {m.actionItemCount} action item
              {m.actionItemCount === 1 ? '' : 's'}
            </span>
          )}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <div
          className="flex -space-x-1.5"
          aria-label={`${people.length} people`}
        >
          {people.slice(0, 5).map((p) => (
            <span
              key={p.id}
              title={p.name}
              className={cn(
                'flex size-6 items-center justify-center rounded-full text-[10px] font-semibold ring-2 ring-panel',
                avatarTone(p.name),
              )}
            >
              {initials(p.name)}
            </span>
          ))}
          {people.length > 5 && (
            <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-fg-muted ring-2 ring-panel">
              +{people.length - 5}
            </span>
          )}
        </div>
        {!past && !m.cancelled && m.videoUrl && (
          <JoinLink url={m.videoUrl} size="sm" />
        )}
      </div>
    </div>
  );
}

/** Opens the pasted video link in a new tab. */
export function JoinLink({
  url,
  size = 'md',
}: {
  url: string;
  size?: 'sm' | 'md';
}) {
  const provider = videoProvider(url);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-primary font-medium text-white shadow-sm hover:bg-primary-hover',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm',
      )}
    >
      <Video className="size-4" aria-hidden="true" />
      Join
      <span className="sr-only">
        {provider ? ` on ${provider}` : ''} (opens in a new tab)
      </span>
    </a>
  );
}
