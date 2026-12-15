/** Formats an ISO date in the user's timezone (falls back to the browser's). */
export function formatDate(
  iso: string | null | undefined,
  timezone?: string | null,
): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: timezone ?? undefined,
  }).format(new Date(iso));
}

export function formatDateTime(
  iso: string | null | undefined,
  timezone?: string | null,
): string {
  if (!iso) return 'Never';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone ?? undefined,
  }).format(new Date(iso));
}

/** All IANA timezones the browser knows, for timezone pickers. */
export function timezones(current?: string | null): string[] {
  const list = Intl.supportedValuesOf('timeZone');
  // Some browsers list an old alias (e.g. Asia/Calcutta for Asia/Kolkata):
  // always offer the saved value so the picker shows it.
  return current && !list.includes(current) ? [current, ...list] : list;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

/**
 * Formats a calendar date ("YYYY-MM-DD", e.g. a due date). Calendar dates
 * have no time of day, so they are shown as-is, without a timezone shift.
 */
export function formatDay(value: string | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

/** Today's date ("YYYY-MM-DD") in the given timezone. */
export function todayIn(timezone?: string | null): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone ?? undefined,
  }).format(new Date());
}
