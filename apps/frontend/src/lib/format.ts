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
export function timezones(): string[] {
  return Intl.supportedValuesOf('timeZone');
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}
