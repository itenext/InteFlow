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
    <nav aria-label="Main" className="flex flex-col gap-1">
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
              className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm text-navy-300/70"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate">{item.label}</span>
              <span className="rounded bg-navy-800 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-navy-300">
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
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-royal-600 text-white'
                : 'text-navy-100 hover:bg-navy-800 hover:text-white',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate">{item.label}</span>
            {item.badge && counts[item.badge] > 0 && (
              <span className="rounded-full bg-red-600 px-1.5 text-[11px] font-semibold leading-5 text-white">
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
