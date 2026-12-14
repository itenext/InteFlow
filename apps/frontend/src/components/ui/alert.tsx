import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { cn } from '@/lib/cn';

type Tone = 'error' | 'success' | 'info';

const styles: Record<Tone, string> = {
  error: 'bg-red-50 text-red-800 ring-red-600/15',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-600/15',
  info: 'bg-royal-50 text-royal-800 ring-royal-600/15',
};

const icons = { error: CircleAlert, success: CircleCheck, info: Info };

export function Alert({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  const Icon = icons[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-lg px-3 py-2 text-sm ring-1 ring-inset',
        styles[tone],
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
