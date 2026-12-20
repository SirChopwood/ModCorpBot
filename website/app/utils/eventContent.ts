/** An event content field as text. Lists are joined with "|", which is also how they are typed. */
export function contentText(value: unknown) {
  return Array.isArray(value) ? value.join(' | ') : String(value ?? '');
}
