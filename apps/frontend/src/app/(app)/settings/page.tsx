import type { Metadata } from 'next';
import { RequireRole } from '@/components/layout/require-role';
import { SettingsPage } from '@/components/features/reports/settings-page';

export const metadata: Metadata = { title: 'Settings' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function Page() {
  return (
    <RequireRole role="ADMIN">
      <SettingsPage />
    </RequireRole>
  );
}
