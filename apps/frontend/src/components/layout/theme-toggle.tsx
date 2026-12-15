'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/cn';
import {
  applyTheme,
  readThemeChoice,
  THEME_STORAGE_KEY,
  type ThemeChoice,
} from '@/lib/theme';

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** Header button to choose Light, Dark or System (the default). */
export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>('system');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Read the saved choice after mounting (the server cannot know it).
  useEffect(() => {
    const timer = setTimeout(() => setChoice(readThemeChoice()), 0);
    return () => clearTimeout(timer);
  }, []);

  // While on "System", follow the operating system as it changes.
  useEffect(() => {
    if (choice !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [choice]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function choose(value: ThemeChoice) {
    setChoice(value);
    setOpen(false);
    try {
      if (value === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, value);
    } catch {
      // Storage blocked: the choice still applies until the page reloads.
    }
    applyTheme(value);
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Theme"
        title="Theme"
        onClick={() => setOpen((value) => !value)}
        className="flex size-9 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg"
      >
        <Sun className="size-[18px] dark:hidden" aria-hidden="true" />
        <Moon className="hidden size-[18px] dark:block" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Theme"
          className="absolute right-0 z-40 mt-1.5 w-40 overflow-hidden rounded-lg border border-border bg-panel py-1 shadow-[var(--shadow-pop)]"
        >
          {OPTIONS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={choice === value}
              onClick={() => choose(value)}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-1.5 text-sm hover:bg-hover',
                choice === value ? 'text-fg' : 'text-fg-muted',
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span className="flex-1 text-left">{label}</span>
              {choice === value && (
                <Check className="size-4 text-royal-700" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
