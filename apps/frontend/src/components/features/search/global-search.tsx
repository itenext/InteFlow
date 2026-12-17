'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { Dialog } from '@/components/ui/dialog';
import { SearchPalette } from './search-palette';
import { goShortcutsFor, isTyping, modKeyLabel } from './shortcuts';

/** How long "G" waits for the second key. */
const GO_WAIT_MS = 1200;

/**
 * The search button in the top bar, the Ctrl+K search box and the app's
 * keyboard shortcuts:
 * - Ctrl+K (⌘K on a Mac) or "/" opens search;
 * - "G" then a letter opens a page (G D Dashboard, G P Projects, ...);
 * - "?" lists the shortcuts.
 */
export function GlobalSearch() {
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [mod, setMod] = useState('Ctrl');
  const goPending = useRef<number | null>(null);
  const role = user?.role ?? 'MEMBER';

  // The browser's platform is only known after mounting.
  useEffect(() => {
    const timer = setTimeout(() => setMod(modKeyLabel()), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const shortcuts = goShortcutsFor(role);
    const otherDialogOpen = () =>
      document.querySelector('dialog[open]:not([data-search-palette])') !==
      null;

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const key = event.key.toLowerCase();

      // Ctrl+K / ⌘K works everywhere, also while typing; it toggles.
      if (key === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey) {
        if (!open && !help && otherDialogOpen()) return;
        event.preventDefault();
        setHelp(false);
        setOpen((value) => !value);
        return;
      }

      if (
        open ||
        help ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isTyping(event.target) ||
        otherDialogOpen()
      ) {
        goPending.current = null;
        return;
      }

      if (goPending.current !== null) {
        const pendingSince = goPending.current;
        goPending.current = null;
        if (Date.now() - pendingSince <= GO_WAIT_MS) {
          const target = shortcuts.find((s) => s.key === key);
          if (target) {
            event.preventDefault();
            router.push(target.item.href);
            return;
          }
        }
      }

      if (event.key === '/') {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === '?') {
        event.preventDefault();
        setHelp(true);
      } else if (key === 'g' && !event.shiftKey) {
        goPending.current = Date.now();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, help, role, router]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K /"
        title={`Search (${mod}+K)`}
        className="flex size-9 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg md:h-8 md:w-60 md:justify-start md:gap-2 md:border md:border-border md:bg-panel md:px-2.5 md:text-fg-subtle"
      >
        <Search className="size-[18px] shrink-0 md:size-4" aria-hidden="true" />
        <span className="hidden flex-1 text-left text-sm md:block">
          Search…
        </span>
        <kbd className="hidden rounded border border-border bg-muted px-1.5 py-px font-sans text-[11px] text-fg-subtle md:block">
          {mod} K
        </kbd>
      </button>

      {/* Mounted while open, so each search starts empty on "All". */}
      {open && <SearchPalette open onClose={() => setOpen(false)} />}

      <Dialog
        open={help}
        title="Keyboard shortcuts"
        onClose={() => setHelp(false)}
      >
        <ShortcutList mod={mod} role={role} />
      </Dialog>
    </>
  );
}

function ShortcutList({
  mod,
  role,
}: {
  mod: string;
  role: 'ADMIN' | 'MEMBER';
}) {
  const rows: { keys: string[]; label: string }[] = [
    { keys: [mod, 'K'], label: 'Search everything' },
    { keys: ['/'], label: 'Search everything' },
    ...goShortcutsFor(role).map((s) => ({
      keys: ['G', s.key.toUpperCase()],
      label: `Go to ${s.item.label}`,
    })),
    { keys: ['?'], label: 'Show these shortcuts' },
  ];
  return (
    <>
      <dl className="divide-y divide-border text-sm">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center justify-between py-2">
            <dt className="text-fg-muted">{row.label}</dt>
            <dd className="flex items-center gap-1">
              {row.keys.map((k, j) => (
                <span key={j} className="flex items-center gap-1">
                  {j > 0 && (
                    <span className="text-xs text-fg-subtle">
                      {row.keys[0] === 'G' ? 'then' : '+'}
                    </span>
                  )}
                  <kbd className="min-w-6 rounded border border-border bg-muted px-1.5 py-0.5 text-center font-sans text-xs text-fg">
                    {k}
                  </kbd>
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-fg-subtle">
        In the search box: arrow keys move, Enter opens, Tab switches between
        All, Projects, Tasks, Messages, Docs and Meetings, Esc closes.
      </p>
    </>
  );
}
