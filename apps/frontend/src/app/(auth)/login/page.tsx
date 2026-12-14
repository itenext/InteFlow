import type { Metadata } from 'next';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { Brand } from '@/components/layout/brand';

export const metadata: Metadata = { title: 'Sign in' };

// Layout only. Real sign-in (with backend checks) is built in Stage 2,
// so the form is disabled rather than pretending to work.
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-12">
      <div className="w-full max-w-sm">
        <Brand showTagline className="mb-8 justify-center" />
        <div className="rounded-[var(--radius-card)] border border-border bg-white p-6 shadow-[var(--shadow-card)] sm:p-8">
          <h1 className="text-lg font-semibold text-navy-900">
            Sign in to InteFlow
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Use the account your Admin created for you.
          </p>

          <form className="mt-6 space-y-4">
            <fieldset disabled className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-navy-900"
                >
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  className="mt-1 block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm disabled:cursor-not-allowed"
                />
              </div>
              <div>
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-navy-900"
                >
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  className="mt-1 block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm disabled:cursor-not-allowed"
                />
              </div>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-royal-600 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Lock className="size-4" aria-hidden="true" />
                Sign in
              </button>
            </fieldset>
          </form>

          <p className="mt-4 rounded-lg bg-royal-50 px-3 py-2 text-xs text-royal-800">
            Sign-in is enabled in Stage 2.{' '}
            <Link href="/dashboard" className="font-medium underline">
              Go to the dashboard preview
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
