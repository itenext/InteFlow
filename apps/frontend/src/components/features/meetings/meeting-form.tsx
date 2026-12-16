'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  MEETING_AGENDA_MAX,
  MEETING_TITLE_MAX,
  ROLE_LABELS,
  type MeetingDetail,
  type MentionCandidate,
  type ProjectSummary,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { avatarTone, initials } from '@/lib/format';
import { fromZoned, toZoned } from '@/lib/zoned-time';
import { errorMessage } from '@/services/api-client';
import * as meetingsApi from '@/services/meetings.api';
import { listProjects } from '@/services/projects.api';

const textareaClass =
  'block w-full rounded-md border border-border-strong bg-panel px-3 py-1.5 text-sm text-fg shadow-sm placeholder:text-fg-subtle focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/25';

/** The next half hour, as the default start. */
function nextSlot(timezone?: string | null) {
  const now = new Date();
  now.setUTCMinutes(now.getUTCMinutes() < 30 ? 30 : 60, 0, 0);
  return toZoned(now.toISOString(), timezone);
}

function addMinutes(time: string, minutes: number) {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const total = Math.min(h * 60 + m + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Schedule a meeting, or edit one (organizer or Admin). */
export function MeetingFormDialog({
  open,
  meeting,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** Editing this meeting; a new one when absent. */
  meeting?: MeetingDetail;
  onClose: () => void;
  onSaved: (meeting: MeetingDetail) => void;
}) {
  const { user } = useAuth();
  const tz = user?.timezone;
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [people, setPeople] = useState<MentionCandidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(() => initial(meeting, tz));

  const projectId = meeting ? (meeting.project?.id ?? null) : form.projectId;

  useEffect(() => {
    if (!open || meeting) return;
    let active = true;
    listProjects({ archived: 'exclude', pageSize: 100, sort: 'name' })
      .then((res) => active && setProjects(res.data))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, meeting]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    meetingsApi
      .meetingPeople(projectId)
      .then((list) => active && setPeople(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, [open, projectId]);

  const organizerId = meeting?.organizer.id ?? user?.id;
  const invitable = useMemo(
    () => (people ?? []).filter((p) => p.id !== organizerId),
    [people, organizerId],
  );

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    // People who can no longer be invited (e.g. left the project) drop off.
    const allowed = new Set(invitable.map((p) => p.id));
    const keep = new Set(meeting?.attendees.map((a) => a.user.id) ?? []);
    const input = {
      title: form.title,
      agenda: form.agenda,
      startsAt: fromZoned(form.date, form.start, tz),
      endsAt: fromZoned(form.date, form.end, tz),
      videoUrl: form.videoUrl.trim() || null,
      attendeeIds: form.attendeeIds.filter(
        (id) => allowed.has(id) || keep.has(id),
      ),
    };
    try {
      const saved = meeting
        ? await meetingsApi.updateMeeting(meeting.id, input)
        : await meetingsApi.createMeeting({
            ...input,
            projectId: form.projectId,
          });
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      title={meeting ? 'Edit meeting' : 'Schedule a meeting'}
      description={
        meeting
          ? 'People are told when the time or the link changes.'
          : 'Everyone you invite gets a notification and a reminder 15 minutes before.'
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Title">
          {(id) => (
            <Input
              id={id}
              required
              maxLength={MEETING_TITLE_MAX}
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="Sprint planning"
            />
          )}
        </Field>
        {!meeting && (
          <Field
            label="Project"
            hint="A project meeting can only invite people in that project."
          >
            {(id, hint) => (
              <Select
                id={id}
                aria-describedby={hint}
                value={form.projectId ?? ''}
                onChange={(e) => {
                  set('projectId', e.target.value || null);
                  set('attendeeIds', []);
                }}
              >
                <option value="">No project (team meeting)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.key})
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2 [&>div]:min-w-0 [&_input]:min-w-0">
          <Field label="Date">
            {(id) => (
              <Input
                id={id}
                type="date"
                required
                value={form.date}
                onChange={(e) => set('date', e.target.value)}
              />
            )}
          </Field>
          <Field label="Start">
            {(id) => (
              <Input
                id={id}
                type="time"
                required
                step={300}
                value={form.start}
                onChange={(e) => {
                  const start = e.target.value;
                  setForm((f) => ({
                    ...f,
                    start,
                    // Keep the length when the start moves.
                    end: start ? addMinutes(start, f.length) : f.end,
                  }));
                }}
              />
            )}
          </Field>
          <Field label="End">
            {(id) => (
              <Input
                id={id}
                type="time"
                required
                step={300}
                value={form.end}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    end: e.target.value,
                    length: minutesBetween(f.start, e.target.value) || f.length,
                  }))
                }
              />
            )}
          </Field>
        </div>
        <Field
          label="Video link"
          hint="Paste a Google Meet, Zoom or Teams link (optional)."
        >
          {(id, hint) => (
            <Input
              id={id}
              type="url"
              inputMode="url"
              aria-describedby={hint}
              maxLength={500}
              placeholder="https://meet.google.com/…"
              value={form.videoUrl}
              onChange={(e) => set('videoUrl', e.target.value)}
            />
          )}
        </Field>
        <Field label="Agenda">
          {(id) => (
            <textarea
              id={id}
              rows={4}
              maxLength={MEETING_AGENDA_MAX}
              placeholder={'1. Where we are\n2. Decisions needed'}
              value={form.agenda}
              onChange={(e) => set('agenda', e.target.value)}
              className={textareaClass}
            />
          )}
        </Field>
        <fieldset>
          <legend className="text-sm font-medium text-fg">Invite</legend>
          {people === null ? (
            <p className="mt-1 text-sm text-fg-subtle">Loading…</p>
          ) : invitable.length === 0 ? (
            <p className="mt-1 text-sm text-fg-subtle">
              Nobody else can be invited to this meeting.
            </p>
          ) : (
            <ul className="mt-1 max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {invitable.map((p) => {
                const checked = form.attendeeIds.includes(p.id);
                return (
                  <li key={p.id}>
                    <label
                      className={cn(
                        'flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-hover',
                        checked && 'bg-royal-50/60',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          set(
                            'attendeeIds',
                            checked
                              ? form.attendeeIds.filter((id) => id !== p.id)
                              : [...form.attendeeIds, p.id],
                          )
                        }
                        className="size-4 rounded border-border-strong accent-[var(--color-primary)]"
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-6 items-center justify-center rounded-full text-[10px] font-semibold',
                          avatarTone(p.name),
                        )}
                      >
                        {initials(p.name)}
                      </span>
                      <span className="flex-1 text-fg">{p.name}</span>
                      <span className="text-xs text-fg-subtle">
                        {ROLE_LABELS[p.role]}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {meeting ? 'Save changes' : 'Schedule'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function minutesBetween(start: string, end: string) {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(':').map(Number) as [number, number];
  const [eh, em] = end.split(':').map(Number) as [number, number];
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff > 0 ? diff : 0;
}

function initial(meeting: MeetingDetail | undefined, tz?: string | null) {
  if (meeting) {
    const start = toZoned(meeting.startsAt, tz);
    const end = toZoned(meeting.endsAt, tz);
    return {
      title: meeting.title,
      projectId: meeting.project?.id ?? null,
      date: start.date,
      start: start.time,
      end: end.time,
      length: minutesBetween(start.time, end.time) || 30,
      videoUrl: meeting.videoUrl ?? '',
      agenda: meeting.agenda,
      attendeeIds: meeting.attendees.map((a) => a.user.id),
    };
  }
  const slot = nextSlot(tz);
  return {
    title: '',
    projectId: null as string | null,
    date: slot.date,
    start: slot.time,
    end: addMinutes(slot.time, 30),
    length: 30,
    videoUrl: '',
    agenda: '',
    attendeeIds: [] as string[],
  };
}
