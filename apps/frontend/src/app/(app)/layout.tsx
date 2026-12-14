import { AppShell } from '@/components/layout/app-shell';

// Stage 1 has no sign-in yet, so the shell previews the Admin layout.
// Stage 2 replaces this with the signed-in user's role from the API.
export default function AppLayout({ children }: LayoutProps<'/'>) {
  return <AppShell role="ADMIN">{children}</AppShell>;
}
