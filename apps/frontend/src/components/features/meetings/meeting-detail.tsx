'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ListTodo,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  MEETING_ACTION_MAX,
  MEETING_MINUTES_MAX,
  MEETING_RESPONSE_LABELS,
  videoProvider,
  type MeetingDetail,
  type MeetingResponse,
  type MentionCandidate,
  type ProjectSummary,
} from '@inteflow/shared';
import { PresenceDot } from '@/components/features/collaboration/presence';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { useRealtimeEvent } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';
import { avatarTone, formatDateTime, formatDay, initials } from '@/lib/format';
import { formatLongDay, formatTime } from '@/lib/zoned-time';
import { errorMessage } from '@/services/api-client';
import * as meetingsApi from '@/services/meetings.api';
import { listProjects } from '@/services/projects.api';
import { MeetingFormDialog } from './meeting-form';
import { JoinLink } from './meetings-list';

const textareaClass =
  'block w-full rounded-md border border-border-strong bg-panel px-3 py-1.5 text-sm text-fg shadow-sm placeholder:text-fg-subtle focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/25';

const RESPONSE_TONE: Record<MeetingResponse, string> = {
  ACCEPTED: 'text-emerald-700',
  DECLINED: 'text-red-700',
  PENDING: 'text-fg-subtle',
};

export function MeetingDetailView() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [meeting, setMeeting] = useState<MeetingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  // When the page opened (whether the meeting has ended).
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      setMeeting(await meetingsApi.getMeeting(id));
      setError(null);
    } catch (err) {
      if ((err as { statusCode?: number }).statusCode === 404) {
        setNotFound(true);
      } else setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  useRealtimeEvent('notification:new', (n) => {
    if (n.entityType === 'MEETING' && n.entityId === id) void load();
  });

  async function run(call: () => Promise<MeetingDetail>) {
    setBusy(true);
    setError(null);
    try {
      setMeeting(await call());
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (notFound) {
    return (
      <div className="space-y-3 py-16 text-center">
        <p className="text-sm text-fg-muted">
          This meeting does not exist or you are not invited to it.
        </p>
        <Link href="/meetings" className="text-sm font-medium text-royal-700">
          Back to meetings
        </Link>
      </div>
    );
  }
  if (!meeting) {
    return error ? (
      <Alert tone="error">{error}</Alert>
    ) : (
      <p className="py-16 text-center text-sm text-fg-subtle">Loading…</p>
    );
  }

  const tz = user?.timezone;
  const ended = new Date(meeting.endsAt).getTime() < now;
  const provider = videoProvider(meeting.videoUrl);

  return (
    <div className="space-y-6">
      <Link
        href="/meetings"
        className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Meetings
      </Link>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1
              className={cn(
                'text-2xl font-semibold tracking-tight text-fg',
                meeting.cancelled && 'text-fg-subtle line-through',
              )}
            >
              {meeting.title}
            </h1>
            {meeting.cancelled && (
              <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">
                Cancelled
              </span>
            )}
            {ended && !meeting.cancelled && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-fg-muted ring-1 ring-inset ring-border">
                Ended
              </span>
            )}
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="size-4" aria-hidden="true" />
              {formatLongDay(meeting.startsAt, tz)},{' '}
              {formatTime(meeting.startsAt, tz)} –{' '}
              {formatTime(meeting.endsAt, tz)}
            </span>
            {meeting.project && (
              <Link
                href={`/projects/${meeting.project.id}`}
                className="hover:underline"
              >
                {meeting.project.name} ({meeting.project.key})
              </Link>
            )}
            <span>
              Organized by{' '}
              {meeting.organizer.id === user?.id
                ? 'you'
                : meeting.organizer.name}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {meeting.canEdit && (
            <>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden="true" />
                Edit
              </Button>
              <Button
                variant="secondary"
                onClick={() => setConfirmCancel(true)}
              >
                <X className="size-4" aria-hidden="true" />
                Cancel meeting
              </Button>
            </>
          )}
          {meeting.videoUrl && !meeting.cancelled && !ended && (
            <JoinLink url={meeting.videoUrl} />
          )}
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {meeting.myResponse && !meeting.cancelled && !ended && (
        <Card className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-fg">
            {meeting.myResponse === 'PENDING'
              ? 'Are you going?'
              : `You replied: ${MEETING_RESPONSE_LABELS[meeting.myResponse]}.`}
          </p>
          <div className="flex gap-2">
            {(['ACCEPTED', 'DECLINED'] as const).map((r) => (
              <Button
                key={r}
                size="sm"
                variant={meeting.myResponse === r ? 'primary' : 'secondary'}
                aria-pressed={meeting.myResponse === r}
                disabled={busy}
                onClick={() =>
                  void run(() => meetingsApi.respondToMeeting(meeting.id, r))
                }
              >
                {r === 'ACCEPTED' ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : (
                  <X className="size-4" aria-hidden="true" />
                )}
                {MEETING_RESPONSE_LABELS[r]}
              </Button>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Section title="Agenda">
            {meeting.agenda ? (
              <p className="whitespace-pre-line text-sm text-fg-muted">
                {meeting.agenda}
              </p>
            ) : (
              <p className="text-sm text-fg-subtle">No agenda yet.</p>
            )}
          </Section>
          <Minutes meeting={meeting} busy={busy} run={run} />
          <ActionItems meeting={meeting} busy={busy} run={run} />
        </div>

        <div className="space-y-6">
          <Section title={`People (${meeting.attendees.length + 1})`}>
            <ul className="space-y-2.5">
              <PersonRow
                id={meeting.organizer.id}
                name={meeting.organizer.name}
                note="Organizer"
              />
              {meeting.attendees.map((a) => (
                <PersonRow
                  key={a.user.id}
                  id={a.user.id}
                  name={a.user.name}
                  note={MEETING_RESPONSE_LABELS[a.response]}
                  noteClass={RESPONSE_TONE[a.response]}
                />
              ))}
            </ul>
          </Section>
          {meeting.videoUrl && (
            <Section title="Video call">
              <p className="text-sm text-fg-muted">{provider}</p>
              <a
                href={meeting.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 block break-all text-sm text-royal-700 hover:underline"
              >
                {meeting.videoUrl}
              </a>
            </Section>
          )}
        </div>
      </div>

      {editing && (
        <MeetingFormDialog
          open
          meeting={meeting}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setMeeting(saved);
            setEditing(false);
          }}
        />
      )}
      <Dialog
        open={confirmCancel}
        title="Cancel this meeting?"
        description="Everyone invited is told. The meeting stays in the list, marked as cancelled."
        onClose={() => setConfirmCancel(false)}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
            Keep it
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              if (await run(() => meetingsApi.cancelMeeting(meeting.id))) {
                setConfirmCancel(false);
              }
            }}
          >
            Cancel meeting
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-fg">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

function PersonRow({
  id,
  name,
  note,
  noteClass,
}: {
  id: string;
  name: string;
  note: string;
  noteClass?: string;
}) {
  return (
    <li className="flex items-center gap-2.5">
      <span className="relative block size-7 shrink-0">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-7 items-center justify-center rounded-full text-[10px] font-semibold',
            avatarTone(name),
          )}
        >
          {initials(name)}
        </span>
        <PresenceDot userId={id} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-fg">{name}</span>
      <span className={cn('text-xs', noteClass ?? 'text-fg-subtle')}>
        {note}
      </span>
    </li>
  );
}

type Run = (call: () => Promise<MeetingDetail>) => Promise<boolean>;

function Minutes({
  meeting,
  busy,
  run,
}: {
  meeting: MeetingDetail;
  busy: boolean;
  run: Run;
}) {
  const { user } = useAuth();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Section
      title="Minutes"
      action={
        meeting.canTakeMinutes &&
        draft === null && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setDraft(meeting.minutes ?? '')}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            {meeting.minutes ? 'Edit' : 'Write minutes'}
          </Button>
        )
      }
    >
      {draft !== null ? (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => meetingsApi.saveMinutes(meeting.id, draft))) {
              setDraft(null);
            }
          }}
        >
          <textarea
            aria-label="Minutes"
            rows={8}
            maxLength={MEETING_MINUTES_MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="What was discussed and decided"
            className={textareaClass}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={busy}>
              Save minutes
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : meeting.minutes ? (
        <>
          <p className="whitespace-pre-line text-sm text-fg-muted">
            {meeting.minutes}
          </p>
          {meeting.minutesUpdatedBy && (
            <p className="mt-3 text-xs text-fg-subtle">
              Last edited by {meeting.minutesUpdatedBy.name},{' '}
              {formatDateTime(meeting.minutesUpdatedAt, user?.timezone)}
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-fg-subtle">
          No minutes yet. Anyone in the meeting can write them.
        </p>
      )}
    </Section>
  );
}

function ActionItems({
  meeting,
  busy,
  run,
}: {
  meeting: MeetingDetail;
  busy: boolean;
  run: Run;
}) {
  const [people, setPeople] = useState<MentionCandidate[]>([]);
  const [text, setText] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [converting, setConverting] = useState<string | null>(null);

  useEffect(() => {
    if (!meeting.canTakeMinutes) return;
    let active = true;
    meetingsApi
      .meetingPeople(meeting.project?.id ?? null)
      .then((list) => active && setPeople(list))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [meeting.canTakeMinutes, meeting.project?.id]);

  return (
    <Section title="Action items">
      {meeting.actionItems.length === 0 && (
        <p className="text-sm text-fg-subtle">
          No action items yet.
          {meeting.canCreateTasks
            ? ' Add them here, then turn them into tasks.'
            : ' Add them here; the Admin can turn them into tasks.'}
        </p>
      )}
      <ul className="divide-y divide-border">
        {meeting.actionItems.map((item) => (
          <li key={item.id} className="flex items-start gap-3 py-2.5">
            <ListTodo
              className="mt-0.5 size-4 shrink-0 text-fg-subtle"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-fg">{item.text}</p>
              <p className="mt-0.5 text-xs text-fg-subtle">
                {item.assignee ? item.assignee.name : 'Unassigned'}
                {item.dueDate && ` · due ${formatDay(item.dueDate)}`}
                {' · added by '}
                {item.createdBy.name}
              </p>
            </div>
            {item.task ? (
              <Link
                href={`/tasks/${item.task.id}`}
                className="shrink-0 rounded-md bg-royal-50 px-1.5 py-0.5 font-mono text-xs text-royal-700 ring-1 ring-inset ring-royal-600/20 hover:underline"
              >
                {item.task.ref}
              </Link>
            ) : (
              <div className="flex shrink-0 items-center gap-1">
                {meeting.canCreateTasks && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      meeting.project
                        ? void run(() =>
                            meetingsApi.createTaskFromAction(
                              meeting.id,
                              item.id,
                            ),
                          )
                        : setConverting(item.id)
                    }
                  >
                    Create task
                  </Button>
                )}
                {item.canDelete && (
                  <button
                    type="button"
                    aria-label="Delete action item"
                    title="Delete"
                    disabled={busy}
                    onClick={() =>
                      void run(() =>
                        meetingsApi.deleteActionItem(meeting.id, item.id),
                      )
                    }
                    className="rounded-md p-1 text-fg-subtle hover:bg-hover hover:text-red-700"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {meeting.canTakeMinutes && (
        <form
          className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-[1fr_10rem_9.5rem_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() =>
              meetingsApi.addActionItem(meeting.id, {
                text,
                assigneeId: assigneeId || null,
                dueDate: dueDate || null,
              }),
            );
            if (ok) {
              setText('');
              setAssigneeId('');
              setDueDate('');
            }
          }}
        >
          <Input
            aria-label="Action item"
            required
            maxLength={MEETING_ACTION_MAX}
            placeholder="Add an action item"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Select
            aria-label="Who"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
          >
            <option value="">Unassigned</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Input
            aria-label="Due date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={!text.trim()}>
            Add
          </Button>
        </form>
      )}

      {converting && (
        <ProjectPicker
          onClose={() => setConverting(null)}
          onPick={async (projectId) => {
            const ok = await run(() =>
              meetingsApi.createTaskFromAction(
                meeting.id,
                converting,
                projectId,
              ),
            );
            if (ok) setConverting(null);
          }}
          busy={busy}
        />
      )}
    </Section>
  );
}

/** For a meeting without a project: where should the task go? */
function ProjectPicker({
  onClose,
  onPick,
  busy,
}: {
  onClose: () => void;
  onPick: (projectId: string) => void;
  busy: boolean;
}) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [projectId, setProjectId] = useState('');
  useEffect(() => {
    let active = true;
    listProjects({ archived: 'exclude', pageSize: 100, sort: 'name' })
      .then((res) => active && setProjects(res.data))
      .catch(() => active && setProjects([]));
    return () => {
      active = false;
    };
  }, []);
  return (
    <Dialog
      open
      title="Create a task"
      description="This meeting has no project. Choose where the task goes."
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (projectId) onPick(projectId);
        }}
      >
        <Select
          aria-label="Project"
          required
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
        >
          <option value="">{projects ? 'Choose a project' : 'Loading…'}</option>
          {projects?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.key})
            </option>
          ))}
        </Select>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!projectId}>
            Create task
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
