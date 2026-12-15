import type { Metadata } from 'next';
import { RequireRole } from '@/components/layout/require-role';
import { ReportsPage } from '@/components/features/reports/reports-page';

export const metadata: Metadata = { title: 'Reports & Analytics' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function Page() {
  return (
    <RequireRole role="ADMIN">
      <ReportsPage />
    </RequireRole>
  );
}
