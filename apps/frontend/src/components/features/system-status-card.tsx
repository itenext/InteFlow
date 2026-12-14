'use client';

import { Database, RefreshCw, Server } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/card';
import { StatusBadge, type StatusTone } from '@/components/ui/status-badge';
import { useHealth } from '@/hooks/use-health';
import { cn } from '@/lib/cn';

/** Live status of the API and database, read from GET /api/v1/health. */
export function SystemStatusCard() {
  const { data, error, loading, checkedAt, refresh } = useHealth();

  const apiTone: StatusTone = data ? 'good' : error ? 'bad' : 'neutral';
  const dbTone: StatusTone = data
    ? data.database.status === 'up'
      ? 'good'
      : 'bad'
    : error
      ? 'bad'
      : 'neutral';

  return (
    <Card aria-live="polite">
      <CardHeader
        title="System status"
        description="Live check of the InteFlow API and database"
        action={
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-navy-800 hover:bg-surface disabled:opacity-60"
          >
            <RefreshCw
              className={cn('size-3.5', loading && 'animate-spin')}
              aria-hidden="true"
            />
            Check now
          </button>
        }
      />
      <dl className="divide-y divide-border">
        <StatusRow
          icon={<Server className="size-4" aria-hidden="true" />}
          label="API"
          tone={apiTone}
          value={data ? 'OK' : error ? 'Unreachable' : 'Checking…'}
          detail={
            data
              ? `Version ${data.version} · ${data.environment} · up ${formatUptime(data.uptimeSeconds)}`
              : (error ?? undefined)
          }
        />
        <StatusRow
          icon={<Database className="size-4" aria-hidden="true" />}
          label="Database"
          tone={dbTone}
          value={
            data
              ? data.database.status === 'up'
                ? 'OK'
                : 'Down'
              : error
                ? 'Unknown'
                : 'Checking…'
          }
          detail={
            data?.database.status === 'up'
              ? `PostgreSQL answered in ${data.database.latencyMs} ms`
              : data
                ? 'The API is running but cannot reach PostgreSQL. Is it started?'
                : undefined
          }
        />
      </dl>
      <p className="border-t border-border px-5 py-3 text-xs text-slate-500">
        {checkedAt
          ? `Last checked at ${checkedAt.toLocaleTimeString()}`
          : 'Checking…'}
      </p>
    </Card>
  );
}

function StatusRow({
  icon,
  label,
  tone,
  value,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  tone: StatusTone;
  value: string;
  detail?: string;
}) {
  return (
    <div className="flex items-start gap-3 px-5 py-4">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-navy-700">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-sm font-medium text-navy-900">{label}</dt>
        {detail && (
          <dd className="mt-0.5 break-words text-xs text-slate-500">
            {detail}
          </dd>
        )}
      </div>
      <dd>
        <StatusBadge tone={tone}>{value}</StatusBadge>
      </dd>
    </div>
  );
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}
