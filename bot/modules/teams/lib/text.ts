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
