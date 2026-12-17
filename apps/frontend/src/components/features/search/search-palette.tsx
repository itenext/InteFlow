'use client';

import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileText,
  FolderKanban,
  ListChecks,
  Loader2,
  MessagesSquare,
  Search,
  Video,
  type LucideIcon,
} from 'lucide-react';
import {
  SEARCH_KIND_LABELS,
  SEARCH_KINDS,
  SEARCH_MIN_LENGTH,
  TASK_STATUS_LABELS,
  searchHref,
  searchTerms,
  type SearchKind,
  type SearchResults,
} from '@inteflow/shared';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { formatTime } from '@/lib/zoned-time';
import { errorMessage } from '@/services/api-client';
import * as api from '@/services/search.api';
import { pagesFor } from './shortcuts';

const DEBOUNCE_MS = 200;

interface Row {
  key: string;
  group: string;
  href: string;
  icon: LucideIcon;
  title: string;
  /** Shown before the title in a monospace font (task ref, project key). */
  code?: string;
  /** Second line (message or page text). */
  snippet?: string;
  /** Right-hand detail: project, date, status. */
  meta?: string;
  tag?: string;
}

interface SearchPaletteProps {
  open: boolean;
  onClose: () => void;
}

/**
 * The Ctrl+K search box: pages to go to, and projects, tasks, messages,
 * docs and meetings the person can open. Arrow keys move, Enter opens,
 * Tab switches between "All" and one kind, Escape closes.
 */
export function SearchPalette({ open, onClose }: SearchPaletteProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const router = useRouter();
  const { user } = useAuth();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<SearchKind | null>(null);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
      inputRef.current?.select();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const trimmed = query.trim();
  const searching = trimmed.length >= SEARCH_MIN_LENGTH;

  // Ask the server after a short pause in typing; only the latest answer counts.
  useEffect(() => {
    if (!open || !searching) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api
        .search(trimmed, kind ?? undefined, controller.signal)
        .then((data) => {
          setResults(data);
          setError(null);
        })
        .catch((err) => {
          if (!controller.signal.aborted) setError(errorMessage(err));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, searching, trimmed, kind]);

  const terms = useMemo(() => searchTerms(trimmed), [trimmed]);
  const timezone = user?.timezone;

  const rows = useMemo<Row[]>(() => {
    const pages = user ? pagesFor(user.role) : [];
    const pageRows: Row[] = (
      searching
        ? pages.filter((p) =>
            terms.every((t) => p.label.toLowerCase().includes(t)),
          )
        : pages
    ).map((p) => ({
      key: `page:${p.href}`,
      group: 'Go to',
      href: p.href,
      icon: p.icon,
      title: p.label,
    }));
    if (!searching) return pageRows;
    // Results of an earlier query stay until the new ones arrive.
    const r = results;
    const found: Row[] = r
      ? [
          ...r.projects.map((p) => ({
            key: `project:${p.id}`,
            group: SEARCH_KIND_LABELS.projects,
            href: searchHref.project(p),
            icon: FolderKanban,
            code: p.key,
            title: p.name,
            tag: p.archived ? 'Archived' : undefined,
          })),
          ...r.tasks.map((t) => ({
            key: `task:${t.id}`,
            group: SEARCH_KIND_LABELS.tasks,
            href: searchHref.task(t),
            icon: ListChecks,
            code: t.ref,
            title: t.title,
            meta: `${TASK_STATUS_LABELS[t.status]} · ${t.project.name}`,
          })),
          ...r.messages.map((m) => ({
            key: `message:${m.id}`,
            group: SEARCH_KIND_LABELS.messages,
            href: searchHref.message(m),
            icon: MessagesSquare,
            title: `${m.sender.name} ${m.direct ? 'to' : 'in'} ${m.direct && m.sender.id !== user?.id ? 'you' : m.where}${m.inThread ? ' (thread)' : ''}`,
            snippet: m.snippet,
            meta: formatDate(m.createdAt, timezone),
          })),
          ...r.docs.map((d) => ({
            key: `doc:${d.id}`,
            group: SEARCH_KIND_LABELS.docs,
            href: searchHref.doc(d),
            icon: FileText,
            title: d.title,
            snippet: d.snippet || undefined,
            meta: d.project.name,
          })),
          ...r.meetings.map((m) => ({
            key: `meeting:${m.id}`,
            group: SEARCH_KIND_LABELS.meetings,
            href: searchHref.meeting(m),
            icon: Video,
            title: m.title,
            meta: `${formatDate(m.startsAt, timezone)}, ${formatTime(m.startsAt, timezone)}${m.project ? ` · ${m.project.name}` : ''}`,
            tag: m.cancelled ? 'Cancelled' : undefined,
          })),
        ]
      : [];
    return [...(kind ? [] : pageRows), ...found];
  }, [user, searching, terms, results, kind, timezone]);

  const current = Math.min(active, Math.max(rows.length - 1, 0));

  // Keep the highlighted row in view.
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [current, rows]);

  function close() {
    onClose();
  }

  function go(row: Row | undefined) {
    if (!row) return;
    onClose();
    router.push(row.href);
  }

  function changeQuery(value: string) {
    setQuery(value);
    setActive(0);
    if (value.trim().length < SEARCH_MIN_LENGTH) {
      setResults(null);
      setError(null);
      setLoading(false);
    }
  }

  function changeKind(next: SearchKind | null) {
    setKind(next);
    setActive(0);
    setResults(null);
    inputRef.current?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive(rows.length ? (current + 1) % rows.length : 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(rows.length ? (current - 1 + rows.length) % rows.length : 0);
    } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      go(rows[current]);
    } else if (event.key === 'Tab') {
      // Tab and Shift+Tab move through All, Projects, Tasks, ...
      event.preventDefault();
      const order: (SearchKind | null)[] = [null, ...SEARCH_KINDS];
      const i = order.indexOf(kind);
      const step = event.shiftKey ? -1 : 1;
      changeKind(order[(i + step + order.length) % order.length]!);
    }
  }

  const empty = searching && results && !loading && rows.length === 0 && !error;

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        // A click on the backdrop (outside the panel) closes it.
        if (event.target === ref.current) close();
      }}
      aria-label="Search"
      data-search-palette=""
      className="mx-auto mt-[12vh] mb-auto w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-[var(--radius-card)] border border-border bg-panel p-0 text-fg shadow-[var(--shadow-pop)] backdrop:bg-black/40"
    >
      {open && (
        <div className="flex max-h-[70vh] flex-col">
          <div className="flex items-center gap-2.5 border-b border-border px-4">
            {loading ? (
              <Loader2
                className="size-4 shrink-0 animate-spin text-fg-subtle"
                aria-hidden="true"
              />
            ) : (
              <Search
                className="size-4 shrink-0 text-fg-subtle"
                aria-hidden="true"
              />
            )}
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => changeQuery(e.target.value)}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={
                rows[current] ? `${listId}-${current}` : undefined
              }
              aria-autocomplete="list"
              placeholder="Search projects, tasks, messages, docs and meetings…"
              maxLength={100}
              className="h-12 w-full bg-transparent text-[15px] text-fg placeholder:text-fg-subtle focus:outline-none"
            />
            <kbd className="hidden rounded border border-border px-1.5 py-0.5 text-[11px] text-fg-subtle sm:block">
              Esc
            </kbd>
          </div>

          <div
            role="tablist"
            aria-label="What to search"
            className="flex gap-1 overflow-x-auto border-b border-border px-3 py-2"
          >
            {([null, ...SEARCH_KINDS] as (SearchKind | null)[]).map((k) => (
              <button
                key={k ?? 'all'}
                type="button"
                role="tab"
                aria-selected={kind === k}
                tabIndex={-1}
                onClick={() => changeKind(k)}
                className={cn(
                  'shrink-0 rounded-md px-2 py-1 text-xs font-medium',
                  kind === k
                    ? 'bg-royal-50 text-royal-700'
                    : 'text-fg-muted hover:bg-hover hover:text-fg',
                )}
              >
                {k ? SEARCH_KIND_LABELS[k] : 'All'}
              </button>
            ))}
          </div>

          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Results"
            className="flex-1 overflow-y-auto py-1.5"
          >
            {rows.map((row, i) => {
              const Icon = row.icon;
              const first = i === 0 || rows[i - 1]!.group !== row.group;
              return (
                <Fragment key={row.key}>
                  {first && (
                    <li
                      role="presentation"
                      className="px-4 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-fg-subtle"
                    >
                      {row.group}
                    </li>
                  )}
                  <li
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === current}
                    onMouseMove={() => i !== current && setActive(i)}
                    onClick={() => go(row)}
                    className={cn(
                      'mx-1.5 flex cursor-pointer items-start gap-3 rounded-md px-2.5 py-2',
                      i === current && 'bg-hover',
                    )}
                  >
                    <Icon
                      className="mt-0.5 size-4 shrink-0 text-fg-subtle"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        {row.code && (
                          <span className="shrink-0 font-mono text-xs text-fg-subtle">
                            {row.code}
                          </span>
                        )}
                        <span className="truncate text-sm text-fg">
                          <Highlight text={row.title} terms={terms} />
                        </span>
                        {row.tag && (
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-fg-subtle">
                            {row.tag}
                          </span>
                        )}
                      </span>
                      {row.snippet && (
                        <span className="mt-0.5 line-clamp-2 text-xs text-fg-muted">
                          <Highlight text={row.snippet} terms={terms} />
                        </span>
                      )}
                    </span>
                    {row.meta && (
                      <span className="hidden shrink-0 pt-0.5 text-xs text-fg-subtle sm:block">
                        {row.meta}
                      </span>
                    )}
                  </li>
                </Fragment>
              );
            })}
            {error && (
              <li
                role="presentation"
                className="px-4 py-6 text-center text-sm text-red-600"
              >
                {error}
              </li>
            )}
            {empty && (
              <li
                role="presentation"
                className="px-4 py-8 text-center text-sm text-fg-subtle"
              >
                Nothing found for “{trimmed}”
                {kind ? ` in ${SEARCH_KIND_LABELS[kind].toLowerCase()}` : ''}.
              </li>
            )}
            {!searching && kind && (
              <li
                role="presentation"
                className="px-4 py-8 text-center text-sm text-fg-subtle"
              >
                Type to search {SEARCH_KIND_LABELS[kind].toLowerCase()}.
              </li>
            )}
          </ul>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2 text-[11px] text-fg-subtle">
            <span>
              <Key>↑</Key> <Key>↓</Key> move
            </span>
            <span>
              <Key>Enter</Key> open
            </span>
            <span>
              <Key>Tab</Key> filter
            </span>
            <span className="ml-auto hidden sm:inline">
              <Key>?</Key> all shortcuts
            </span>
          </div>
        </div>
      )}
    </dialog>
  );
}

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border border-border bg-muted px-1 py-px font-sans text-[10px] text-fg-muted">
      {children}
    </kbd>
  );
}

/** The text with every search word marked. */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-sm bg-royal-100 px-px text-inherit">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
