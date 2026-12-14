import { LoaderCircle } from 'lucide-react';

export function FullPageSpinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex min-h-screen items-center justify-center gap-2 text-sm text-slate-500"
    >
      <LoaderCircle
        className="size-5 animate-spin text-royal-600"
        aria-hidden="true"
      />
      {label}
    </div>
  );
}
