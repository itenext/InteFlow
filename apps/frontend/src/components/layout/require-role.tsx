'use client';

import { ShieldAlert } from 'lucide-react';
import type { Role } from '@inteflow/shared';
import { useAuth } from '@/contexts/auth-context';

/**
 * Hides a page from other roles. The API enforces the same rule, so this
 * only avoids showing a page that would fail.
 */
export function RequireRole({
  role,
  children,
}: {
  role: Role;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  if (user?.role !== role) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <ShieldAlert className="size-8 text-slate-400" aria-hidden="true" />
        <h1 className="text-lg font-semibold text-navy-900">
          You do not have access to this page
        </h1>
        <p className="text-sm text-slate-500">
          Ask your Admin if you think you should.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}
