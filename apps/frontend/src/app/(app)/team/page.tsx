import type { Metadata } from 'next';
import { RequireRole } from '@/components/layout/require-role';
import { TeamManager } from '@/components/features/team/team-manager';

export const metadata: Metadata = { title: 'Team' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function TeamPage() {
  return (
    <RequireRole role="ADMIN">
      <TeamManager />
    </RequireRole>
  );
}
