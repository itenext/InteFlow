/**
 * Wall-clock dates and times in a chosen timezone (the person's profile
 * timezone), so a meeting at "10:00" means 10:00 for them whatever the
 * computer's own setting is.
 */

function parts(date: Date, timeZone?: string) {
  const values = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => values.find((p) => p.type === type)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

/** "YYYY-MM-DD" and "HH:mm" of an instant, in the timezone. */
export function toZoned(
  iso: string,
  timeZone?: string | null,
): { date: string; time: string } {
  return parts(new Date(iso), timeZone ?? undefined);
}

/** The instant (ISO) of a wall-clock date and time in the timezone. */
export function fromZoned(
  date: string,
  time: string,
  timeZone?: string | null,
): string {
  const tz = timeZone ?? undefined;
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  // Correct by the zone's offset at that moment (twice, for DST edges).
  let guess = asUtc;
  for (let i = 0; i < 2; i += 1) {
    const shown = parts(new Date(guess), tz);
    const shownUtc = Date.parse(`${shown.date}T${shown.time}:00Z`);
    guess += asUtc - shownUtc;
  }
  return new Date(guess).toISOString();
}

/** "10:00 am" in the timezone. */
export function formatTime(iso: string, timeZone?: string | null): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timeZone ?? undefined,
  }).format(new Date(iso));
}

/** "Friday, 18 December" in the timezone. */
export function formatLongDay(iso: string, timeZone?: string | null): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: timeZone ?? undefined,
  }).format(new Date(iso));
}
