import { AuthGate } from '@/components/layout/auth-gate';

// Signed-in pages render only after the browser restores the session
// (the access token lives in memory). Each page therefore sets
// `export const instant = false` to skip instant-navigation prerendering.
export default function AppLayout({ children }: LayoutProps<'/'>) {
  return <AuthGate>{children}</AuthGate>;
}
