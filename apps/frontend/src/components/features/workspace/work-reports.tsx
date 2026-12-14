'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  formatMinutes,
  todayInTimezone,
  type PaginationMeta,
  type ProjectSummary,
  type WorkLogTotal,
  type WorkLogView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/field';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';
import * as workspaceApi from '@/services/workspace.api';
import { WorkLogList } from './work-log-list';

function shift(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function monday(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return shift(date, -((day + 6) % 7));
}

/** Admin: everyone's work logs and time per person. */
export function WorkReports() {
  const { user } = useAuth();
  const today = todayInTimezone(user?.timezone);
  const [from, setFrom] = useState(monday(today));
  const [to, setTo] = useState(today);
  const [projectId, setProjectId] = useState('');
  const [personId, setPersonId] = useState('');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [totals, setTotals] = useState<WorkLogTotal[] | null>(null);
  const [logs, setLogs] = useState<WorkLogView[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    projectsApi
      .listProjects({ sort: 'name', archived: 'include', pageSize: 100 })
      .then((r) => setProjects(r.data))
      .catch(() => setProjects([]));
  }, []);

  const load = useCallback(async () => {
    if (!from || !to) return;
    try {
      const [t, l] = await Promise.all([
        workspaceApi.workLogTotals({
          from,
          to,
          projectId: projectId || undefined,
        }),
        workspaceApi.listWorkLogs({
          from,
          to,
          projectId: projectId || undefined,
          userId: personId || undefined,
          page,
          pageSize: 50,
        }),
      ]);
      setTotals(t);
      setLogs(l.data);
      setMeta(l.meta ?? null);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [from, to, projectId, personId, page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const preset = (start: string, end: string) => {
    setFrom(start);
    setTo(end);
    setPage(1);
  };
  const thisWeek = monday(today);
  const teamMinutes = totals?.reduce((s, t) => s + t.minutes, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
          Work Reports
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          What the team logged, and the time per person.
        </p>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => preset(today, today)}
            >
              Today
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => preset(thisWeek, today)}
            >
              This week
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => preset(shift(thisWeek, -7), shift(thisWeek, -1))}
            >
              Last week
            </Button>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="From">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  max={to}
                  value={from}
                  onChange={(e) => preset(e.target.value, to)}
                />
              )}
            </Field>
            <Field label="To">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  min={from}
                  value={to}
                  onChange={(e) => preset(from, e.target.value)}
                />
              )}
            </Field>
            <Field label="Project">
              {(id) => (
                <Select
                  id={id}
                  value={projectId}
                  onChange={(e) => {
                    setProjectId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.key} · {p.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </div>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}

      <Card>
        <CardHeader
          title="Time per person"
          description={
            totals
              ? `Team total: ${formatMinutes(teamMinutes)}. Select a person to see their entries.`
              : undefined
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-surface text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Person</th>
                <th className="px-5 py-3 font-medium">Time</th>
                <th className="px-5 py-3 font-medium">Days logged</th>
                <th className="px-5 py-3 font-medium">Entries</th>
                <th className="px-5 py-3 font-medium">Blockers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {totals?.map((t) => (
                <tr
                  key={t.user.id}
                  className={cn(personId === t.user.id && 'bg-royal-50')}
                >
                  <td className="px-5 py-2.5">
                    <button
                      type="button"
                      className="font-medium text-navy-900 hover:text-royal-700 hover:underline"
                      aria-pressed={personId === t.user.id}
                      onClick={() => {
                        setPersonId(personId === t.user.id ? '' : t.user.id);
                        setPage(1);
                      }}
                    >
                      {t.user.name}
                    </button>
                  </td>
                  <td className="px-5 py-2.5 text-slate-700">
                    {t.minutes === 0 ? (
                      <span className="text-slate-400">Nothing logged</span>
                    ) : (
                      formatMinutes(t.minutes)
                    )}
                  </td>
                  <td className="px-5 py-2.5 text-slate-700">{t.days}</td>
                  <td className="px-5 py-2.5 text-slate-700">{t.entries}</td>
                  <td
                    className={cn(
                      'px-5 py-2.5',
                      t.blockers > 0
                        ? 'font-medium text-amber-800'
                        : 'text-slate-700',
                    )}
                  >
                    {t.blockers}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {totals?.length === 0 && (
            <p className="px-5 py-8 text-center text-sm text-slate-500">
              No Team Members yet.
            </p>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader
          title={
            personId
              ? `Entries: ${totals?.find((t) => t.user.id === personId)?.user.name ?? ''}`
              : 'All entries'
          }
          action={
            personId ? (
              <Button variant="ghost" size="sm" onClick={() => setPersonId('')}>
                Show everyone
              </Button>
            ) : undefined
          }
        />
        <div className="p-5">
          {logs.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">
              No work logged in this period.
            </p>
          )}
          <WorkLogList logs={logs} showPerson />
          {meta && meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm">
              <span className="text-slate-500">
                Page {meta.page} of {meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Newer
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Older
                </Button>
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
