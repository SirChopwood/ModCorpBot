/**
 * Quiet hours: a daily stretch, in UTC, when scheduled events don't start. Times are minutes
 * after midnight (0 to 1439). A range whose start is later than its end wraps past midnight,
 * so 22:00 to 06:00 is quiet overnight.
 */

const MINUTES_PER_DAY = 1440;

interface QuietHours {
  quietStart: number | null;
  quietEnd: number | null;
}

/** Minutes after midnight UTC for a time. */
function minuteOfDay(at: number) {
  const d = new Date(at);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function hasQuietHours(c: QuietHours): c is { quietStart: number; quietEnd: number } {
  return c.quietStart !== null && c.quietEnd !== null && c.quietStart !== c.quietEnd;
}

/** Whether a time falls inside the quiet hours. */
export function isQuiet(c: QuietHours, at = Date.now()) {
  if (!hasQuietHours(c)) return false;

  const m = minuteOfDay(at);
  const { quietStart: start, quietEnd: end } = c;

  return start < end ? m >= start && m < end : m >= start || m < end;
}

/** When the quiet hours that `at` falls in end: the next time the clock reaches quietEnd. */
export function quietEndsAt(c: { quietEnd: number }, at = Date.now()) {
  const d = new Date(at);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

  let end = midnight + c.quietEnd * 60_000;
  if (end <= at) end += MINUTES_PER_DAY * 60_000;

  return end;
}

/** "04:00" from minutes after midnight. */
export function formatTime(minutes: number) {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(minutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/** Minutes after midnight from "4:00" or "04:00"; null if it isn't a time. */
export function parseTime(text: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) return null;

  const h = Number(match[1]);
  const m = Number(match[2]);
  return h < 24 && m < 60 ? h * 60 + m : null;
}
