import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Communication } from '@/components/features/collaboration/communication';
import { FullPageSpinner } from '@/components/ui/spinner';

export const metadata: Metadata = { title: 'Communication' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function CommunicationPage() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Communication />
    </Suspense>
  );
}
