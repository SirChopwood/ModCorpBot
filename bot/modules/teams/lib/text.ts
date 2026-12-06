/** Answer matching that forgives case, accents, punctuation and extra spaces. */
export function normalise(s: string) {
  return s
    .normalize('NFKD')
    // Split accented letters apart, then drop the accents (combining marks U+0300 to U+036F).
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** A shuffled copy of the list (Fisher-Yates). The original is left alone. */
export function shuffled<T>(list: T[]) {
  const a = [...list];

  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }

  return a;
}

/**
 * A whole number from a content field (fields are saved as text), kept between min and max.
 * Empty or not a number gives the fallback.
 */
export function numberField(data: Record<string, unknown>, key: string, fallback: number, min: number, max: number) {
  const raw = data[key];
  const n = raw === undefined || raw === null || raw === '' ? NaN : Math.round(Number(raw));

  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
