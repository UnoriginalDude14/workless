/**
 * One place for how the product writes a moment in time.
 *
 * The rule: a date the reader has to decode is a date that failed. Absolute
 * dates are written in French, short month, 24-hour clock — "4 déc. 2026,
 * 23:05". Relative time is only used where the exact minute does not matter,
 * and it always says how long ago in words, never a raw timestamp.
 */

const DATE_TIME = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const DATE_ONLY = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const TIME_ONLY = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "4 déc. 2026, 23:05" — the default for anything a human reads. */
export function formatDateTime(iso: string | null | undefined): string {
  const date = parse(iso);
  return date ? DATE_TIME.format(date) : "—";
}

/** "4 déc. 2026" — when the hour adds nothing. */
export function formatDate(iso: string | null | undefined): string {
  const date = parse(iso);
  return date ? DATE_ONLY.format(date) : "—";
}

/** "23:05:12" — inside a run, where the day is known. */
export function formatTime(iso: string | null | undefined): string {
  const date = parse(iso);
  return date ? TIME_ONLY.format(date) : "—";
}

/** "il y a 4 min" — only where the exact minute is noise. */
export function formatAgo(iso: string | null | undefined): string {
  const date = parse(iso);
  if (!date) return "—";
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return `il y a ${seconds} s`;
  if (seconds < 3600) return `il y a ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `il y a ${Math.floor(seconds / 3600)} h`;
  if (seconds < 2_592_000) return `il y a ${Math.floor(seconds / 86_400)} j`;
  return formatDate(iso);
}

/** "1,4 s" · "820 ms" · "2 min 06 s" — a duration, never a decimal soup. */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes} min ${String(seconds).padStart(2, "0")} s`;
}
