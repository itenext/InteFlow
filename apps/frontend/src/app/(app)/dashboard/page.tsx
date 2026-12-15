import type { Metadata } from 'next';
import { CircleCheck, Circle } from 'lucide-react';
import { SystemStatusCard } from '@/components/features/system-status-card';
import { DashboardStats } from '@/components/features/workspace/dashboard-stats';
import { RoleOverview } from '@/components/features/reports/role-overview';
import { WelcomeHeading } from '@/components/features/welcome-heading';
import { Card, CardHeader } from '@/components/ui/card';
import { CURRENT_STAGE } from '@/config/navigation';
import { cn } from '@/lib/cn';

export const metadata: Metadata = { title: 'Dashboard' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

// The development roadmap (from the project plan), not business data.
// Live numbers come from GET /dashboard (DashboardStats) and, for the
// Admin, GET /reports/overview.
const ROADMAP = [
  { stage: 1, name: 'Foundation', detail: 'Apps, database, API, app shell' },
  { stage: 2, name: 'Sign-in and team accounts', detail: 'Admin + 9 members' },
  { stage: 3, name: 'Projects', detail: 'Projects, members, milestones' },
  { stage: 4, name: 'Tasks and approvals', detail: 'Review workflow' },
  { stage: 5, name: 'Member workspace', detail: 'My tasks, work logs' },
  { stage: 6, name: 'Collaboration', detail: 'Messages, notifications, files' },
  { stage: 7, name: 'Reports and analytics', detail: 'Dashboards, CSV' },
  { stage: 8, name: 'Testing and launch', detail: 'Security, deployment' },
];

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <WelcomeHeading />

      <DashboardStats />

      <RoleOverview />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <SystemStatusCard />
        </div>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Build progress"
            description={`Stage ${CURRENT_STAGE} of ${ROADMAP.length}`}
          />
          <ol className="space-y-3 px-5 py-4">
            {ROADMAP.map((item) => {
              const done = item.stage <= CURRENT_STAGE;
              const Icon = done ? CircleCheck : Circle;
              return (
                <li key={item.stage} className="flex items-start gap-3">
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 size-4 shrink-0',
                      done ? 'text-royal-600' : 'text-slate-300',
                    )}
                  />
                  <div>
                    <p
                      className={cn(
                        'text-sm',
                        done ? 'font-medium text-navy-900' : 'text-slate-600',
                      )}
                    >
                      Stage {item.stage}: {item.name}
                    </p>
                    <p className="text-xs text-slate-500">{item.detail}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>
    </div>
  );
}
