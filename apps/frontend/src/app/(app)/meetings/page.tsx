import type { Metadata } from 'next';
import { MeetingsList } from '@/components/features/meetings/meetings-list';

export const metadata: Metadata = { title: 'Meetings' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function MeetingsPage() {
  return <MeetingsList />;
}
