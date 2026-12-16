import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DocView } from '@/components/features/docs/doc-view';

export const metadata: Metadata = { title: 'Doc' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function DocPage() {
  return (
    <Suspense>
      <DocView />
    </Suspense>
  );
}
