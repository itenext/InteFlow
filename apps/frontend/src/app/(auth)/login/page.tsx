import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Brand } from '@/components/layout/brand';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-12">
      <div className="w-full max-w-sm">
        <Brand showTagline size="lg" className="mb-8 justify-center" />
        <div className="rounded-[var(--radius-card)] border border-border bg-white p-6 shadow-[var(--shadow-card)] sm:p-8">
          <h1 className="text-lg font-semibold text-navy-900">
            Sign in to InteFlow
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Use the account your Admin created for you.
          </p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
        <p className="mt-6 text-center text-xs text-slate-500">
          Forgot your password? Ask your Admin to reset it.
        </p>
      </div>
    </main>
  );
}
