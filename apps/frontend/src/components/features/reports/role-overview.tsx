'use client';

import { useAuth } from '@/contexts/auth-context';
import { AdminOverview, MemberOverview } from './dashboard-overview';

/** The dashboard section for the signed-in user's role. */
export function RoleOverview() {
  const { user } = useAuth();
  if (!user) return null;
  return user.role === 'ADMIN' ? <AdminOverview /> : <MemberOverview />;
}
