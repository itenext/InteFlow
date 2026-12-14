import { Suspense } from 'react';
import { AuthGate } from '@/components/layout/auth-gate';
import { FullPageSpinner } from '@/components/ui/spinner';

// Signed-in pages render only after the browser restores the session
// (the access token lives in memory). Each page therefore sets
// `export const instant = false` to skip instant-navigation prerendering.
// AuthGate reads the pathname, which is only known at request time on
// pages with dynamic params (e.g. /projects/[id]), hence the Suspense.
export default function AppLayout({ children }: LayoutProps<'/'>) {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <AuthGate>{children}</AuthGate>
    </Suspense>
  );
}
