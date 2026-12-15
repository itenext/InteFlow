import Image from 'next/image';
import mark from '@/assets/brand/mark.png';
import markInverted from '@/assets/brand/mark-inverted.png';
import { cn } from '@/lib/cn';

interface BrandProps {
  showTagline?: boolean;
  /** Larger logo for the sign-in pages. */
  size?: 'md' | 'lg';
  /** Wordmark only, without the second line (sidebar and top bar). */
  compact?: boolean;
  className?: string;
}

/**
 * The InteFlow logo: the flow mark (recoloured to the app's navy and
 * royal blue, with a lighter version for the dark theme) and the two-tone
 * wordmark, as in the original artwork.
 */
export function Brand({
  showTagline,
  size = 'md',
  compact,
  className,
}: BrandProps) {
  const large = size === 'lg';
  const px = large ? 56 : compact ? 30 : 40;
  const markClass = large ? 'size-14' : compact ? 'size-[30px]' : 'size-10';
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <Image
        src={mark}
        alt=""
        width={px}
        height={px}
        priority
        className={cn('shrink-0 dark:hidden', markClass)}
      />
      <Image
        src={markInverted}
        alt=""
        width={px}
        height={px}
        priority
        className={cn('hidden shrink-0 dark:block', markClass)}
      />
      <span className="flex flex-col leading-tight">
        <span
          className={cn(
            'font-bold tracking-tight',
            large ? 'text-2xl' : compact ? 'text-[17px]' : 'text-lg',
          )}
        >
          <span className="text-fg">Inte</span>
          <span className="text-royal-600 dark:text-royal-400">Flow</span>
        </span>
        {!compact && (
          <span
            className={cn('text-fg-subtle', large ? 'text-xs' : 'text-[11px]')}
          >
            {showTagline
              ? 'One Team. Every Project. Complete Workflow.'
              : 'by Intenext Solutions'}
          </span>
        )}
      </span>
    </div>
  );
}
