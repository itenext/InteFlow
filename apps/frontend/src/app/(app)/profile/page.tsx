import type { Metadata } from 'next';
import { ProfileView } from '@/components/features/profile/profile-view';

export const metadata: Metadata = { title: 'My profile' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function ProfilePage() {
  return <ProfileView />;
}
