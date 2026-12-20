/** Minutes after midnight as "04:00", for a time input. Empty when not set. */
export function toTime(minutes: number | null) {
  if (minutes === null) return '';
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** "04:00" from a time input as minutes after midnight, or null when empty. */
export function fromTime(value: string) {
  if (!value) return null;
  const [h = 0, m = 0] = value.split(':').map(Number);
  return h * 60 + m;
}
