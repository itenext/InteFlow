import type { Metadata } from 'next';
import { NotificationsPage } from '@/components/features/collaboration/notifications-page';

export const metadata: Metadata = { title: 'Notifications' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function Page() {
  return <NotificationsPage />;
}
