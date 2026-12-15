'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import { ROLE_LABELS, type PublicUser } from '@inteflow/shared';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { avatarTone, initials } from '@/lib/format';

export function UserMenu({ user }: { user: PublicUser }) {
  const { logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function signOut() {
    setOpen(false);
    await logout();
    router.replace('/login');
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-hover"
      >
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-full text-xs font-semibold',
            avatarTone(user.name),
          )}
        >
          {initials(user.name)}
        </span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-medium text-fg">{user.name}</span>
          <span className="block text-xs text-fg-subtle">
            {ROLE_LABELS[user.role]}
          </span>
        </span>
        <ChevronDown className="size-4 text-fg-subtle" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-lg border border-border bg-panel py-1 shadow-[var(--shadow-pop)]"
        >
          <div className="border-b border-border px-3 py-2 sm:hidden">
            <p className="text-sm font-medium text-fg">{user.name}</p>
            <p className="text-xs text-fg-subtle">{ROLE_LABELS[user.role]}</p>
          </div>
          <Link
            role="menuitem"
            href="/profile"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-sm text-fg hover:bg-hover"
          >
            <UserRound className="size-4" aria-hidden="true" />
            My profile
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
