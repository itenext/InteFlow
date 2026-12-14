import Link from 'next/link';
import { Brand } from '@/components/layout/brand';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Brand />
      <div>
        <h1 className="text-2xl font-semibold text-navy-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you are looking for does not exist or you do not have access
          to it.
        </p>
      </div>
      <Link
        href="/dashboard"
        className="rounded-lg bg-royal-600 px-4 py-2 text-sm font-medium text-white hover:bg-royal-700"
      >
        Back to dashboard
      </Link>
    </main>
  );
}
