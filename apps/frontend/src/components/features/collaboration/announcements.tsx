'use client';

import { useCallback, useEffect, useState } from 'react';
import { Megaphone, Plus } from 'lucide-react';
import type { AnnouncementStatus, AnnouncementView } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge';
import { useAuth } from '@/contexts/auth-context';
import { useRealtimeEvent, useUnreadCounts } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/collaboration.api';
import { AttachmentChip, FilesPanel } from './attachments';

const STATUS: Record<AnnouncementStatus, { label: string; tone: StatusTone }> =
  {
    DRAFT: { label: 'Draft', tone: 'neutral' },
    PUBLISHED: { label: 'Published', tone: 'good' },
    ARCHIVED: { label: 'Archived', tone: 'neutral' },
  };

const textareaClass =
  'block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-slate-900 focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/20';

/** ISO time → value for <input type="datetime-local"> in the browser's zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ---------------------------------------------------------------------------
// Team Members: current announcements
// ---------------------------------------------------------------------------

export function AnnouncementsFeed() {
  const { user } = useAuth();
  const { refreshCounts } = useUnreadCounts();
  const [items, setItems] = useState<AnnouncementView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.listAnnouncements());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);
  useRealtimeEvent('announcement:published', () => void load());
  useRealtimeEvent('resync', () => void load());

  async function markRead(id: string) {
    try {
      const saved = await api.markAnnouncementRead(id);
      setItems((list) => list?.map((a) => (a.id === id ? saved : a)) ?? null);
      refreshCounts();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">Announcements</h1>
        <p className="mt-1 text-sm text-slate-500">
          News and notices from the Admin for the whole team.
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {items === null && !error && (
        <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
      )}
      {items?.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <Megaphone
            className="mx-auto size-8 text-slate-300"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm text-slate-500">
            No announcements right now.
          </p>
        </Card>
      )}
      <div className="space-y-4">
        {items?.map((a) => (
          <Card
            key={a.id}
            className={cn('p-5', !a.read && 'ring-2 ring-royal-500/30')}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-navy-900">
                  {a.title}
                  {!a.read && (
                    <span className="ml-2 rounded-full bg-royal-600 px-2 py-0.5 align-middle text-[11px] font-semibold text-white">
                      New
                    </span>
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {a.createdBy.name} ·{' '}
                  {a.publishedAt &&
                    formatDateTime(a.publishedAt, user?.timezone)}
                  {a.expiresAt &&
                    ` · Until ${formatDateTime(a.expiresAt, user?.timezone)}`}
                </p>
              </div>
              {!a.read && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => markRead(a.id)}
                >
                  Mark as read
                </Button>
              )}
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">
              {a.body}
            </p>
            {a.attachments.length > 0 && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {a.attachments.map((f) => (
                  <AttachmentChip key={f.id} file={f} />
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Admin: write, publish, archive
// ---------------------------------------------------------------------------

const FILTERS: { value: AnnouncementStatus | undefined; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'ARCHIVED', label: 'Archived' },
];

type Confirm = {
  kind: 'publish' | 'archive' | 'delete';
  announcement: AnnouncementView;
} | null;

export function AnnouncementsManager() {
  const { user } = useAuth();
  const [status, setStatus] = useState<AnnouncementStatus | undefined>();
  const [items, setItems] = useState<AnnouncementView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AnnouncementView | 'new' | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [teamSize, setTeamSize] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.listAnnouncements(status));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [status]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    api
      .directory()
      .then((people) =>
        setTeamSize(people.filter((p) => p.role === 'MEMBER').length),
      )
      .catch(() => undefined);
  }, []);

  async function runConfirm() {
    if (!confirm) return;
    setBusy(true);
    setError(null);
    try {
      const id = confirm.announcement.id;
      if (confirm.kind === 'publish') await api.publishAnnouncement(id);
      if (confirm.kind === 'archive') await api.archiveAnnouncement(id);
      if (confirm.kind === 'delete') await api.deleteAnnouncement(id);
      setConfirm(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={status === f.value}
            onClick={() => setStatus(f.value)}
            className={cn(
              'rounded-full px-3 py-1.5 text-sm font-medium',
              status === f.value
                ? 'bg-navy-900 text-white'
                : 'bg-white text-slate-600 ring-1 ring-inset ring-border hover:bg-surface',
            )}
          >
            {f.label}
          </button>
        ))}
        <Button className="ml-auto" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden="true" />
          New announcement
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {items === null && !error && (
        <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
      )}
      {items?.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <Megaphone
            className="mx-auto size-8 text-slate-300"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm text-slate-500">
            No announcements{status ? ' with this status' : ' yet'}.
          </p>
        </Card>
      )}

      <div className="space-y-4">
        {items?.map((a) => (
          <Card key={a.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-navy-900">
                    {a.title}
                  </h2>
                  <StatusBadge tone={STATUS[a.status].tone}>
                    {STATUS[a.status].label}
                  </StatusBadge>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {a.publishedAt
                    ? `Published ${formatDateTime(a.publishedAt, user?.timezone)}`
                    : `Last saved ${formatDateTime(a.updatedAt, user?.timezone)}`}
                  {a.expiresAt &&
                    ` · Shows until ${formatDateTime(a.expiresAt, user?.timezone)}`}
                  {a.status !== 'DRAFT' &&
                    ` · Read by ${a.readCount ?? 0} of ${a.recipientCount ?? 0}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {a.status !== 'ARCHIVED' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing(a)}
                  >
                    Edit
                  </Button>
                )}
                {a.status === 'DRAFT' && (
                  <>
                    <Button
                      size="sm"
                      onClick={() =>
                        setConfirm({ kind: 'publish', announcement: a })
                      }
                    >
                      Publish
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setConfirm({ kind: 'delete', announcement: a })
                      }
                    >
                      Delete
                    </Button>
                  </>
                )}
                {a.status === 'PUBLISHED' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setConfirm({ kind: 'archive', announcement: a })
                    }
                  >
                    Archive
                  </Button>
                )}
              </div>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">
              {a.body}
            </p>
            <div className="mt-4 border-t border-border pt-4">
              <FilesPanel
                ownerType="ANNOUNCEMENT"
                ownerId={a.id}
                canUpload={a.status !== 'ARCHIVED'}
                emptyText="No files attached."
              />
            </div>
          </Card>
        ))}
      </div>

      <AnnouncementForm
        key={editing === 'new' ? 'new' : (editing?.id ?? 'closed')}
        announcement={editing === 'new' ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
        onSaved={async () => {
          setEditing(null);
          await load();
        }}
      />

      <Dialog
        open={confirm !== null}
        title={
          confirm?.kind === 'publish'
            ? 'Publish this announcement?'
            : confirm?.kind === 'archive'
              ? 'Archive this announcement?'
              : 'Delete this draft?'
        }
        description={
          confirm?.kind === 'publish'
            ? `Every active Team Member${teamSize !== null ? ` (${teamSize})` : ''} will see it and get a notification.`
            : confirm?.kind === 'archive'
              ? 'It stops showing to the team. Read receipts are kept.'
              : 'The draft and its files are removed. Nobody else has seen it.'
        }
        onClose={() => setConfirm(null)}
      >
        <p className="text-sm font-medium text-navy-900">
          {confirm?.announcement.title}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
          <Button
            variant={confirm?.kind === 'publish' ? 'primary' : 'danger'}
            loading={busy}
            onClick={runConfirm}
          >
            {confirm?.kind === 'publish'
              ? 'Publish'
              : confirm?.kind === 'archive'
                ? 'Archive'
                : 'Delete'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function AnnouncementForm({
  announcement,
  open,
  onClose,
  onSaved,
}: {
  announcement: AnnouncementView | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(announcement?.title ?? '');
  const [body, setBody] = useState(announcement?.body ?? '');
  const [expires, setExpires] = useState(
    toLocalInput(announcement?.expiresAt ?? null),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const input = {
      title: title.trim(),
      body: body.trim(),
      expiresAt: expires ? new Date(expires).toISOString() : null,
    };
    try {
      if (announcement) await api.updateAnnouncement(announcement.id, input);
      else await api.createAnnouncement(input);
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      title={announcement ? 'Edit announcement' : 'New announcement'}
      description={
        announcement
          ? undefined
          : 'Saved as a draft. Nobody sees it until you publish it. Add files after saving.'
      }
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Title">
          {(id) => (
            <Input
              id={id}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={3}
              maxLength={150}
            />
          )}
        </Field>
        <Field label="Message">
          {(id) => (
            <textarea
              id={id}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              rows={6}
              maxLength={10000}
              className={textareaClass}
            />
          )}
        </Field>
        <Field
          label="Show until (optional)"
          hint="Leave empty to keep it showing until you archive it."
        >
          {(id, hint) => (
            <Input
              id={id}
              aria-describedby={hint}
              type="datetime-local"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {announcement ? 'Save changes' : 'Save draft'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
