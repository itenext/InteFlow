import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MeetingDetailView } from '@/components/features/meetings/meeting-detail';

export const metadata: Metadata = { title: 'Meeting' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function MeetingPage() {
  return (
    <Suspense>
      <MeetingDetailView />
    </Suspense>
  );
}
