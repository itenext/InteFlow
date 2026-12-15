import type { Metadata } from 'next';
import { MyActivity } from '@/components/features/reports/my-activity';

export const metadata: Metadata = { title: 'My Activity' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function MyActivityPage() {
  return <MyActivity />;
}
