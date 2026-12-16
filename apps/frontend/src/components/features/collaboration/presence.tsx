'use client';

import { useIsOnline } from '@/contexts/realtime-context';
import { cn } from '@/lib/cn';

/**
 * A green dot on an avatar while the person has the app open. Put it inside
 * a `relative` avatar wrapper.
 */
export function PresenceDot({
  userId,
  className,
}: {
  userId: string | null | undefined;
  className?: string;
}) {
  const online = useIsOnline(userId);
  if (!online) return null;
  return (
    <span
      className={cn(
        'absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-panel',
        className,
      )}
    >
      <span className="sr-only">Online</span>
    </span>
  );
}
