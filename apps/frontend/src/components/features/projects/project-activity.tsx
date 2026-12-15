'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ActivityEntry, PaginationMeta } from '@inteflow/shared';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDateTime, avatarTone, initials } from '@/lib/format';
import { errorMessage } from '@/services/api-client';
import * as projectsApi from '@/services/projects.api';

/** Newest first, loaded a page at a time. */
export function ProjectActivity({
  projectId,
  version,
}: {
  projectId: string;
  /** Changes when the project changed, to reload the feed. */
  version: number;
}) {
  const { user } = useAuth();
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (page: number) => {
      setLoading(true);
      try {
        const result = await projectsApi.listActivity(projectId, page);
        setEntries((prev) =>
          page === 1 ? result.data : [...prev, ...result.data],
        );
        setMeta(result.meta ?? null);
        setError(null);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    // Deferred so the effect itself does not set state synchronously.
    const timer = setTimeout(() => void loadPage(1), 0);
    return () => clearTimeout(timer);
  }, [loadPage, version]);

  return (
    <Card>
      <CardHeader
        title="Activity"
        description="Everything that changed in this project."
      />
      {error && (
        <div className="p-5">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {!loading && !error && entries.length === 0 && (
        <p className="px-5 py-10 text-center text-sm text-fg-subtle">
          No activity yet.
        </p>
      )}
      <ol className="divide-y divide-border">
        {entries.map((entry) => (
          <li key={entry.id} className="flex gap-3 px-5 py-3">
            <span
              aria-hidden="true"
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                avatarTone(entry.actor?.name ?? 'InteFlow'),
              )}
            >
              {entry.actor ? initials(entry.actor.name) : 'IF'}
            </span>
            <div className="min-w-0">
              <p className="text-sm text-fg-muted">
                <span className="font-medium text-fg">
                  {entry.actor?.name ?? 'InteFlow'}
                </span>{' '}
                {entry.summary}
              </p>
              <p className="text-xs text-fg-subtle">
                <time dateTime={entry.createdAt}>
                  {formatDateTime(entry.createdAt, user?.timezone)}
                </time>
              </p>
            </div>
          </li>
        ))}
      </ol>
      {meta && meta.page < meta.totalPages && (
        <div className="border-t border-border px-5 py-3 text-center">
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={() => loadPage(meta.page + 1)}
          >
            Show older activity
          </Button>
        </div>
      )}
    </Card>
  );
}
