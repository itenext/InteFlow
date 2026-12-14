import { cn } from '@/lib/cn';

interface BrandProps {
  /** Light text for dark backgrounds (sidebar). */
  inverted?: boolean;
  showTagline?: boolean;
  className?: string;
}

export function Brand({ inverted, showTagline, className }: BrandProps) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-royal-600 text-sm font-bold tracking-tight text-white"
      >
        IF
      </span>
      <span className="flex flex-col leading-tight">
        <span
          className={cn(
            'text-base font-semibold tracking-tight',
            inverted ? 'text-white' : 'text-navy-900',
          )}
        >
          InteFlow
        </span>
        <span
          className={cn(
            'text-[11px]',
            inverted ? 'text-navy-200' : 'text-slate-500',
          )}
        >
          {showTagline
            ? 'One Team. Every Project. Complete Workflow.'
            : 'by Intenext Solutions'}
        </span>
      </span>
    </div>
  );
}
