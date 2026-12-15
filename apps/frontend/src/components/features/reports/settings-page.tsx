'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AUDIT_CATEGORIES,
  AUDIT_CATEGORY_LABELS,
  type AuditCategory,
  type AuditLogView,
  type OrganizationSettingsView,
  type PaginationMeta,
  type PublicUser,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { SystemStatusCard } from '@/components/features/system-status-card';
import { useAuth } from '@/contexts/auth-context';
import { formatDateTime, timezones } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/reports.api';
import * as usersApi from '@/services/users.api';
import { CsvButton } from './reports-page';

function OrganisationSettings() {
  const [settings, setSettings] = useState<OrganizationSettingsView | null>(
    null,
  );
  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setName(s.organizationName);
        setTimezone(s.defaultTimezone);
      })
      .catch((err) => setMessage({ tone: 'error', text: errorMessage(err) }));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const saved = await api.updateSettings({
        organizationName: name,
        defaultTimezone: timezone,
      });
      setSettings(saved);
      setMessage({ tone: 'success', text: 'Settings saved.' });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Organisation"
        description="Used across the app. The timezone decides “today” for due dates, overdue tasks, reminders and reports."
      />
      <form onSubmit={save} className="space-y-4 px-5 py-4">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        {!settings ? (
          <div className="h-32 animate-pulse rounded-lg bg-surface" />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Organisation name">
                {(id) => (
                  <Input
                    id={id}
                    required
                    minLength={2}
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Default timezone">
                {(id) => (
                  <Select
                    id={id}
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                  >
                    {timezones(timezone).map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <p className="rounded-lg bg-surface px-3 py-2 text-sm text-fg-muted">
              Active accounts:{' '}
              <strong className="text-fg">
                {settings.activeUsers} of {settings.maxActiveUsers}
              </strong>{' '}
              (1 Admin and up to 9 Team Members, fixed for this version). Manage
              people in{' '}
              <Link href="/team" className="text-royal-700 hover:underline">
                Team
              </Link>
              .
            </p>
            <Button type="submit" loading={saving}>
              Save settings
            </Button>
          </>
        )}
      </form>
    </Card>
  );
}

function AuditHistory() {
  const { user } = useAuth();
  const [filters, setFilters] = useState<api.AuditFilters>({});
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [rows, setRows] = useState<AuditLogView[] | null>(null);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    usersApi
      .listUsers({ status: 'all', pageSize: 100 })
      .then((r) => setPeople(r.data))
      .catch(() => setPeople([]));
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await api.listAuditLogs({ ...filters, page, pageSize: 50 });
      setRows(res.data);
      setMeta(res.meta ?? null);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [filters, page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const set = (patch: Partial<api.AuditFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  return (
    <Card>
      <CardHeader
        title="Audit history"
        description={
          meta
            ? `${meta.total.toLocaleString('en-IN')} entries · who did what, and when`
            : 'Who did what, and when'
        }
        action={<CsvButton path="/audit-logs" params={filters} />}
      />
      <div className="grid gap-3 border-b border-border px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Area">
          {(id) => (
            <Select
              id={id}
              value={filters.category ?? ''}
              onChange={(e) =>
                set({
                  category: (e.target.value || undefined) as AuditCategory,
                })
              }
            >
              <option value="">Everything</option>
              {AUDIT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {AUDIT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Person">
          {(id) => (
            <Select
              id={id}
              value={filters.actorId ?? ''}
              onChange={(e) => set({ actorId: e.target.value || undefined })}
            >
              <option value="">Anyone</option>
              {people.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="From">
          {(id) => (
            <Input
              id={id}
              type="date"
              value={filters.from ?? ''}
              onChange={(e) => set({ from: e.target.value || undefined })}
            />
          )}
        </Field>
        <Field label="To">
          {(id) => (
            <Input
              id={id}
              type="date"
              value={filters.to ?? ''}
              onChange={(e) => set({ to: e.target.value || undefined })}
            />
          )}
        </Field>
      </div>
      {error && (
        <div className="px-5 pt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {rows && rows.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-fg-subtle">
          No entries match these filters.
        </p>
      )}
      {rows && rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-fg-subtle">
              <tr>
                <th className="px-5 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">What</th>
                <th className="px-3 py-2 font-medium">Project</th>
                <th className="px-5 py-2 font-medium">IP address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-hover/50">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-5 py-2 text-fg-muted">
                    {formatDateTime(r.createdAt, user?.timezone)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-fg">
                    {r.actor?.name ?? 'System'}
                  </td>
                  <td className="px-3 py-2 text-fg-muted">
                    {r.summary}
                    <span className="ml-2 font-mono text-xs text-fg-subtle">
                      {r.action}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-fg-muted">
                    {r.project ? (
                      <Link
                        href={`/projects/${r.project.id}`}
                        className="hover:text-royal-700"
                      >
                        {r.project.name}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-2 font-mono text-xs text-fg-subtle">
                    {r.ip ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-fg-muted">
          <span>
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">
          Settings
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          Application settings and the audit history. Your own notification
          choices are in{' '}
          <Link href="/profile" className="text-royal-700 hover:underline">
            My profile
          </Link>
          .
        </p>
      </div>
      <OrganisationSettings />
      <SystemStatusCard />
      <AuditHistory />
    </div>
  );
}
