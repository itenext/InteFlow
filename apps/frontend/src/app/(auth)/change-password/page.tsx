'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { Brand } from '@/components/layout/brand';
import { ChangePasswordForm } from '@/components/features/change-password-form';
import { FullPageSpinner } from '@/components/ui/spinner';
import { useAuth } from '@/contexts/auth-context';

/** First sign-in with a temporary password: choose your own before continuing. */
export default function ChangePasswordPage() {
  const { status, user, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login');
    if (status === 'authenticated' && user && !user.mustChangePassword) {
      router.replace('/dashboard');
    }
  }, [status, user, router]);

  if (status !== 'authenticated' || !user?.mustChangePassword) {
    return <FullPageSpinner />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-12">
      <div className="w-full max-w-sm">
        <Brand showTagline size="lg" className="mb-8 justify-center" />
        <div className="rounded-[var(--radius-card)] border border-border bg-white p-6 shadow-[var(--shadow-card)] sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-royal-50 text-royal-700">
              <KeyRound className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-navy-900">
                Choose your password
              </h1>
              <p className="text-sm text-slate-500">
                Welcome, {user.name}. Replace your temporary password to
                continue.
              </p>
            </div>
          </div>
          <ChangePasswordForm
            currentLabel="Temporary password"
            submitLabel="Save and continue"
          />
          <button
            type="button"
            onClick={() => logout().then(() => router.replace('/login'))}
            className="mt-4 text-xs text-slate-500 underline hover:text-navy-800"
          >
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
}
