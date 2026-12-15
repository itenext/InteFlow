import { useId } from 'react';
import { cn } from '@/lib/cn';

const controlClass =
  'block w-full rounded-md border border-border-strong bg-panel px-3 py-1.5 text-sm text-fg shadow-sm placeholder:text-fg-subtle hover:border-fg-subtle/60 focus:border-royal-500 focus:outline-none focus:ring-2 focus:ring-royal-500/25 disabled:cursor-not-allowed disabled:bg-muted disabled:text-fg-subtle';

interface FieldProps {
  label: string;
  hint?: string;
  children: (id: string, describedBy?: string) => React.ReactNode;
}

/** Label + control + optional hint, wired for screen readers. */
export function Field({ label, hint, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-fg">
        {label}
      </label>
      <div className="mt-1">{children(id, hintId)}</div>
      {hint && (
        <p id={hintId} className="mt-1 text-xs text-fg-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(controlClass, className)} {...props} />;
}

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(controlClass, className)} {...props} />;
}
