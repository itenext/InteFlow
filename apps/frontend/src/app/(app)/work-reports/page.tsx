import type { Metadata } from 'next';
import { RequireRole } from '@/components/layout/require-role';
import { WorkReports } from '@/components/features/workspace/work-reports';

export const metadata: Metadata = { title: 'Work Reports' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function WorkReportsPage() {
  return (
    <RequireRole role="ADMIN">
      <WorkReports />
    </RequireRole>
  );
}
