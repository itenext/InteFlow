import type { Metadata } from 'next';
import { MyWorkLogs } from '@/components/features/workspace/my-work-logs';

export const metadata: Metadata = { title: 'My Work Logs' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function MyWorkLogsPage() {
  return <MyWorkLogs />;
}
