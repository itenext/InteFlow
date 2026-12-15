import Image from 'next/image';
import mark from '@/assets/brand/mark.png';
import markInverted from '@/assets/brand/mark-inverted.png';
import { cn } from '@/lib/cn';

interface BrandProps {
  /** Light text for dark backgrounds (sidebar). */
  inverted?: boolean;
  showTagline?: boolean;
  /** Larger logo for the sign-in pages. */
  size?: 'md' | 'lg';
  className?: string;
}

/**
 * The InteFlow logo: the flow mark (recoloured to the app's navy and
 * royal blue) with the two-tone wordmark, as in the original artwork.
 */
export function Brand({
  inverted,
  showTagline,
  size = 'md',
  className,
}: BrandProps) {
  const large = size === 'lg';
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <Image
        src={inverted ? markInverted : mark}
        alt=""
        width={large ? 56 : 40}
        height={large ? 56 : 40}
        priority
        className={cn('shrink-0', large ? 'size-14' : 'size-10')}
      />
      <span className="flex flex-col leading-tight">
        <span
          className={cn(
            'font-bold tracking-tight',
            large ? 'text-2xl' : 'text-lg',
          )}
        >
          <span className={inverted ? 'text-white' : 'text-navy-900'}>
            Inte
          </span>
          <span className={inverted ? 'text-royal-300' : 'text-royal-600'}>
            Flow
          </span>
        </span>
        <span
          className={cn(
            large ? 'text-xs' : 'text-[11px]',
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
