import type { Metadata } from 'next';
import { DashboardStats } from '@/components/features/workspace/dashboard-stats';
import { RoleOverview } from '@/components/features/reports/role-overview';
import { WelcomeHeading } from '@/components/features/welcome-heading';

export const metadata: Metadata = { title: 'Dashboard' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <WelcomeHeading />
      <DashboardStats />
      <RoleOverview />
    </div>
  );
}
