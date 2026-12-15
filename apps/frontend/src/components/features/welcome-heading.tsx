'use client';

import { useAuth } from '@/contexts/auth-context';

export function WelcomeHeading() {
  const { user } = useAuth();
  const firstName = user?.name.split(' ')[0];
  return (
    <div>
      <h1 className="text-xl font-semibold tracking-tight text-fg sm:text-2xl">
        {firstName ? `Welcome, ${firstName}` : 'Welcome to InteFlow'}
      </h1>
      <p className="mt-1 text-sm text-fg-muted">
        One Team. Every Project. Complete Workflow.
      </p>
    </div>
  );
}
