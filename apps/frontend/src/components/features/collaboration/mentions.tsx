'use client';

import {
  useId,
  useMemo,
  useRef,
  useState,
  type TextareaHTMLAttributes,
} from 'react';
import {
  MAX_MENTIONS,
  ROLE_LABELS,
  type MentionCandidate,
  type UserRef,
} from '@inteflow/shared';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';
import { avatarTone, initials } from '@/lib/format';

/**
 * The people whose "@Full Name" appears in the text (the server checks who
 * may be mentioned). When two people share a name, only the one picked from
 * the list counts.
 */
export function mentionIdsIn(
  body: string,
  candidates: MentionCandidate[],
  picked: ReadonlySet<string> = new Set(),
): string[] {
  const named = new Map<string, number>();
  for (const c of candidates) named.set(c.name, (named.get(c.name) ?? 0) + 1);
  return candidates
    .filter((c) => body.includes(`@${c.name}`))
    .filter((c) => named.get(c.name) === 1 || picked.has(c.id))
    .map((c) => c.id)
    .slice(0, MAX_MENTIONS);
}

/** The "@query" being typed just before the caret, if any. */
function activeQuery(text: string, caret: number) {
  const before = text.slice(0, caret);
  const match = /(^|\s)@([^\s@][^@\n]{0,30})?$/.exec(before);
  if (!match) return null;
  const query = match[2] ?? '';
  return { start: caret - query.length - 1, query };
}

type Props = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange'
> & {
  value: string;
  onValueChange: (value: string) => void;
  candidates: MentionCandidate[];
  /** Called with each person picked from the list. */
  onPick?: (person: MentionCandidate) => void;
};

/**
 * A textarea that suggests people after "@". Arrow keys move, Enter or Tab
 * picks, Escape closes. Picking inserts "@Full Name ".
 */
export function MentionTextarea({
  value,
  onValueChange,
  candidates,
  onPick,
  onKeyDown,
  className,
  ...rest
}: Props) {
  const { user } = useAuth();
  const ref = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [query, setQuery] = useState<{ start: number; query: string } | null>(
    null,
  );
  const [index, setIndex] = useState(0);

  const matches = useMemo(() => {
    if (!query) return [];
    const q = query.query.trim().toLowerCase();
    return candidates
      .filter((c) => c.id !== user?.id)
      .filter((c) =>
        q
          ? c.name
              .toLowerCase()
              .split(/\s+/)
              .some((part) => part.startsWith(q)) ||
            c.name.toLowerCase().startsWith(q)
          : true,
      )
      .slice(0, 6);
  }, [candidates, query, user?.id]);
  // The text is cleared from outside after sending: no list then.
  const open = query !== null && value !== '' && matches.length > 0;

  function update(text: string, caret: number) {
    onValueChange(text);
    setQuery(activeQuery(text, caret));
    setIndex(0);
  }

  function pick(person: MentionCandidate) {
    const el = ref.current;
    if (!el || !query) return;
    const caret = el.selectionStart ?? value.length;
    const insert = `@${person.name} `;
    const next = value.slice(0, query.start) + insert + value.slice(caret);
    onValueChange(next);
    onPick?.(person);
    setQuery(null);
    const position = query.start + insert.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(position, position);
    });
  }

  return (
    <div className="relative min-w-0 flex-1">
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="absolute bottom-full left-0 z-20 mb-1 w-64 overflow-hidden rounded-md border border-border bg-panel py-1 shadow-lg"
        >
          {matches.map((person, i) => (
            <li
              key={person.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === index}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(person);
              }}
              onMouseEnter={() => setIndex(i)}
              className={cn(
                'flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-sm',
                i === index ? 'bg-hover' : '',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold',
                  avatarTone(person.name),
                )}
              >
                {initials(person.name)}
              </span>
              <span className="min-w-0 flex-1 truncate text-fg">
                {person.name}
              </span>
              <span className="text-xs text-fg-subtle">
                {ROLE_LABELS[person.role]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <textarea
        {...rest}
        ref={ref}
        value={value}
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${index}` : undefined}
        className={className}
        onChange={(e) => update(e.target.value, e.target.selectionStart)}
        onClick={(e) =>
          setQuery(
            activeQuery(
              e.currentTarget.value,
              e.currentTarget.selectionStart ?? 0,
            ),
          )
        }
        onBlur={() => setQuery(null)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setIndex((i) => (i + step + matches.length) % matches.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              const person = matches[index];
              if (person) pick(person);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setQuery(null);
              return;
            }
          }
          onKeyDown?.(e);
        }}
      />
    </div>
  );
}

/**
 * Text with the mentioned names highlighted. Only names the server confirmed
 * (the mentions list) are highlighted; anything else is plain text.
 */
export function MentionText({
  body,
  mentions,
  onDark = false,
}: {
  body: string;
  mentions: Pick<UserRef, 'id' | 'name'>[];
  /** On a coloured (own message) bubble. */
  onDark?: boolean;
}) {
  const { user } = useAuth();
  const parts = useMemo(() => {
    if (mentions.length === 0) return [body];
    const names = [...mentions].sort((a, b) => b.name.length - a.name.length);
    const pattern = new RegExp(
      `(${names.map((m) => `@${escapeRegExp(m.name)}`).join('|')})`,
      'g',
    );
    return body.split(pattern);
  }, [body, mentions]);

  return (
    <>
      {parts.map((part, i) => {
        const person =
          i % 2 === 1 ? mentions.find((m) => `@${m.name}` === part) : undefined;
        if (!person) return part;
        const me = person.id === user?.id;
        return (
          <span
            key={i}
            className={cn(
              'rounded px-0.5 font-medium',
              onDark
                ? 'bg-white/20 text-white'
                : me
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-royal-50 text-royal-700',
            )}
          >
            {part}
          </span>
        );
      })}
    </>
  );
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
