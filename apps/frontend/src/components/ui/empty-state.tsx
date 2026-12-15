import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/** A calm, centred message for lists with nothing in them yet. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  /** Less padding, for empty cards on the dashboard. */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'px-5 py-8' : 'px-6 py-14',
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-full border border-border bg-surface text-fg-subtle">
        <Icon className="size-[18px]" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-medium text-fg">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-fg-subtle">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
