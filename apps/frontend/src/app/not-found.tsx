import Link from 'next/link';
import { Brand } from '@/components/layout/brand';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Brand />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-fg-muted">
          The page you are looking for does not exist or you do not have access
          to it.
        </p>
      </div>
      <Link
        href="/dashboard"
        className="inline-flex h-9 items-center rounded-md bg-primary px-3.5 text-sm font-medium text-white hover:bg-primary-hover"
      >
        Back to dashboard
      </Link>
    </main>
  );
}
