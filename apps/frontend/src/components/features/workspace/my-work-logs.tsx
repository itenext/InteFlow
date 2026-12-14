'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  formatMinutes,
  todayInTimezone,
  type PaginationMeta,
  type WorkLogView,
} from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/auth-context';
import { errorMessage } from '@/services/api-client';
import * as workspaceApi from '@/services/workspace.api';
import { WorkLogForm } from './work-log-form';
import { WorkLogList } from './work-log-list';

const PAGE_SIZE = 30;

function shiftDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function MyWorkLogs() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<WorkLogView[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<WorkLogView | null>(null);
  const [deleting, setDeleting] = useState<WorkLogView | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await workspaceApi.listWorkLogs({
        page,
        pageSize: PAGE_SIZE,
      });
      setLogs(result.data);
      setMeta(result.meta ?? null);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setDialogError(null);
    try {
      await workspaceApi.deleteWorkLog(deleting.id);
      setDeleting(null);
      await load();
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // Today and the six days before it, in the user's timezone.
  const weekStart = shiftDays(todayInTimezone(user?.timezone), -6);
  const weekMinutes = logs
    .filter((l) => l.workDate >= weekStart)
    .reduce((s, l) => s + l.minutesSpent, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">
          My Work Logs
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Record what you worked on each day. Logging time does not change task
          status.
          {page === 1 &&
            weekMinutes > 0 &&
            ` Last 7 days: ${formatMinutes(weekMinutes)}.`}
        </p>
      </div>

      <Card>
        <CardHeader title="Add a work log" />
        <div className="p-5">
          <WorkLogForm
            onSaved={() => (page === 1 ? void load() : setPage(1))}
          />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Your logs"
          description="You can change entries from the last 7 days."
        />
        <div className="p-5">
          {error && <Alert tone="error">{error}</Alert>}
          {loading && (
            <p className="py-6 text-center text-sm text-slate-500">Loading…</p>
          )}
          {!loading && !error && logs.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">
              No work logged yet.
            </p>
          )}
          <WorkLogList
            logs={logs}
            onEdit={(l) => {
              setDialogError(null);
              setEditing(l);
            }}
            onDelete={(l) => {
              setDialogError(null);
              setDeleting(l);
            }}
          />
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

      <Dialog
        open={editing !== null}
        title="Edit work log"
        onClose={() => setEditing(null)}
      >
        {editing && (
          <WorkLogForm
            key={editing.id}
            log={editing}
            onSaved={() => {
              setEditing(null);
              void load();
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={deleting !== null}
        title="Delete this work log?"
        description="This removes the entry from your log."
        onClose={() => setDeleting(null)}
      >
        {dialogError && (
          <Alert tone="error" className="mb-4">
            {dialogError}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={remove}>
            Delete
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
