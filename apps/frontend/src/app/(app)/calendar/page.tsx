import type { Metadata } from 'next';
import { CalendarView } from '@/components/features/tasks/calendar-view';

export const metadata: Metadata = { title: 'Calendar' };

// Rendered after the session is restored in the browser (see the layout).
export const instant = false;

export default function CalendarPage() {
  return <CalendarView />;
}
