'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/auth-context';
import { FullPageSpinner } from '@/components/ui/spinner';
import { AppShell } from './app-shell';

/**
 * Shows signed-in pages only to signed-in users, and sends anyone holding a
 * temporary password to the change-password page first.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { status, user, signedOutByUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'unauthenticated') {
      // After an expired session, come back to the same page after signing in.
      const next =
        signedOutByUser || pathname === '/dashboard'
          ? ''
          : `?next=${encodeURIComponent(pathname)}`;
      router.replace(`/login${next}`);
    } else if (status === 'authenticated' && user?.mustChangePassword) {
      router.replace('/change-password');
    }
  }, [status, user, signedOutByUser, pathname, router]);

  if (status !== 'authenticated' || !user || user.mustChangePassword) {
    return <FullPageSpinner />;
  }

  return <AppShell user={user}>{children}</AppShell>;
}
