'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CURRENT_STAGE, type NavItem } from '@/config/navigation';
import { useUnreadCounts } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';

interface SidebarNavProps {
  items: NavItem[];
  onNavigate?: () => void;
}

export function SidebarNav({ items, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const { counts } = useUnreadCounts();

  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((item) => {
        const Icon = item.icon;
        const available = item.stage <= CURRENT_STAGE;
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);

        if (!available) {
          // Not built yet: shown so the layout is complete, but not clickable.
          return (
            <span
              key={item.href}
              aria-disabled="true"
              title={`Available from Stage ${item.stage}`}
              className="flex h-8 cursor-not-allowed items-center gap-2.5 rounded-md px-2.5 text-sm text-fg-subtle/70"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate">{item.label}</span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-fg-subtle">
                Soon
              </span>
            </span>
          );
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors',
              active
                ? 'bg-panel font-medium text-fg shadow-[0_0_0_1px_var(--color-border)]'
                : 'text-fg-muted hover:bg-hover hover:text-fg',
            )}
          >
            <Icon
              className={cn(
                'size-4 shrink-0',
                active
                  ? 'text-royal-600 dark:text-royal-400'
                  : 'text-fg-subtle',
              )}
              aria-hidden="true"
            />
            <span className="flex-1 truncate">{item.label}</span>
            {item.badge && counts[item.badge] > 0 && (
              <span className="min-w-5 rounded-full bg-red-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
                {counts[item.badge] > 99 ? '99+' : counts[item.badge]}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
