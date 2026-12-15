'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/auth-context';

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function WelcomeHeading() {
  const { user } = useAuth();
  const firstName = user?.name.split(' ')[0];
  // The time of day is read in the browser (it differs from the server).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), 0);
    return () => clearTimeout(timer);
  }, []);

  const hello = now ? greeting(now.getHours()) : 'Welcome';
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-fg">
        {firstName ? `${hello}, ${firstName}` : 'Welcome to InteFlow'}
      </h1>
      <p className="mt-1 text-sm text-fg-muted">
        {now
          ? now.toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : ' '}
      </p>
    </div>
  );
}
