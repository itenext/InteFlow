import type { Metadata } from 'next';
import { AnnouncementsFeed } from '@/components/features/collaboration/announcements';

export const metadata: Metadata = { title: 'Announcements' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function AnnouncementsPage() {
  return <AnnouncementsFeed />;
}
